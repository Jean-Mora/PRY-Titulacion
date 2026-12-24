/**
 * Inventario basado en movimientos. No conoce req ni res.
 *
 * Reglas (Arquitectura §5):
 *  1. El stock solo cambia por un movimiento, siempre con UNA operación atómica
 *     de MongoDB ($inc), así ventas simultáneas nunca se pisan.
 *     - ALLOW_NEGATIVE_STOCK=true (por defecto, decisión del autor): la venta
 *       se registra aunque no haya stock y el stock puede quedar negativo.
 *     - ALLOW_NEGATIVE_STOCK=false (regla original de la arquitectura): el $inc
 *       lleva la condición stock >= cantidad; si no alcanza, 409 y no se
 *       registra nada.
 *  2. El stock vive en la variante; el del producto es la suma (virtual).
 *  3. Cada movimiento guarda el stock resultante (stockAfter).
 *
 * Consistencia sin transacciones: el movimiento se valida ANTES de tocar el
 * stock; si aun así la inserción fallara (p. ej. se cae la conexión), se
 * revierte el cambio de stock con la operación inversa. Así funciona igual con
 * Atlas que con un MongoDB local sin réplica (donde no hay transacciones).
 *
 * Tras cada movimiento se emite stock:updated (a todos) y, si la variante
 * cruza su stock mínimo hacia abajo, stock:low (sala staff).
 */
const env = require('../../config/env');
const AppError = require('../../utils/AppError');
const logger = require('../../utils/logger');
const { toSkip, buildPage } = require('../../utils/pagination');
const { publicStock, publicTotal, isLastUnits } = require('../../utils/publicStock');
const stockSocket = require('../../sockets/stock');
const Product = require('../products/products.model');
const User = require('../users/users.model');
const Movement = require('./movements.model');

const { variantLabel } = Product;

/** Motivo por defecto de cada tipo cuando el movimiento viene de la API. */
const DEFAULT_REASON = Object.freeze({ entrada: 'compra', salida: 'venta', ajuste: 'conteo' });

const PRODUCT_FIELDS = 'sku name price stockMin variants';

function findVariant(product, variantId) {
  return product?.variants.find((v) => String(v._id) === String(variantId)) ?? null;
}

function productStock(product) {
  return product.variants.reduce((sum, v) => sum + (v.stock || 0), 0);
}

async function loadProductAndVariant(productId, variantId) {
  const product = await Product.findById(productId).select(PRODUCT_FIELDS).lean();
  if (!product) throw AppError.notFound('Producto no encontrado.', 'PRODUCT_NOT_FOUND');
  const variant = findVariant(product, variantId);
  if (!variant) throw AppError.notFound('La variante no pertenece a este producto.', 'VARIANT_NOT_FOUND');
  return { product, variant };
}

/**
 * Cambia el stock de forma atómica y devuelve { before, after } (stock de la
 * variante antes y después) y el producto ya actualizado.
 */
async function changeStock({ type, productId, variantId, quantity, countedStock, product, variant }) {
  const label = `${product.name} (${variantLabel(variant)})`;

  if (type === 'entrada') {
    const updated = await Product.findOneAndUpdate(
      { _id: productId, 'variants._id': variantId },
      { $inc: { 'variants.$.stock': quantity } },
      { new: true, projection: PRODUCT_FIELDS, lean: true },
    );
    if (!updated) throw AppError.notFound('La variante ya no existe.', 'VARIANT_NOT_FOUND');
    const after = findVariant(updated, variantId).stock;
    return { before: after - quantity, after, updated, delta: quantity };
  }

  if (type === 'salida') {
    // Con stock negativo permitido no hay condición; si no, solo descuenta si alcanza.
    const match = env.ALLOW_NEGATIVE_STOCK ? { _id: variantId } : { _id: variantId, stock: { $gte: quantity } };
    const updated = await Product.findOneAndUpdate(
      { _id: productId, variants: { $elemMatch: match } },
      { $inc: { 'variants.$.stock': -quantity } },
      { new: true, projection: PRODUCT_FIELDS, lean: true },
    );
    if (!updated) {
      // No alcanzó (o la variante desapareció): se lee el stock actual solo para el mensaje.
      const current = findVariant(await Product.findById(productId).select('variants').lean(), variantId);
      if (!current) throw AppError.notFound('La variante ya no existe.', 'VARIANT_NOT_FOUND');
      throw AppError.conflict(
        `Stock insuficiente de ${label}: hay ${current.stock} y se pidieron ${quantity}.`,
        'INSUFFICIENT_STOCK',
      );
    }
    const after = findVariant(updated, variantId).stock;
    return { before: after + quantity, after, updated, delta: -quantity };
  }

  // ajuste: se fija el stock contado; la diferencia sale del valor anterior (misma operación).
  const previous = await Product.findOneAndUpdate(
    { _id: productId, 'variants._id': variantId },
    { $set: { 'variants.$.stock': countedStock } },
    { new: false, projection: PRODUCT_FIELDS, lean: true },
  );
  if (!previous) throw AppError.notFound('La variante ya no existe.', 'VARIANT_NOT_FOUND');
  const before = findVariant(previous, variantId).stock;
  if (before === countedStock) {
    throw AppError.badRequest(`El conteo coincide con el stock actual de ${label} (${before}): no hay nada que ajustar.`, undefined, 'COUNT_UNCHANGED');
  }
  const updated = {
    ...previous,
    variants: previous.variants.map((v) => (String(v._id) === String(variantId) ? { ...v, stock: countedStock } : v)),
  };
  return { before, after: countedStock, updated, delta: countedStock - before };
}

/** Deshace un cambio de stock si el movimiento no pudo guardarse. */
async function revertStock(productId, variantId, delta) {
  try {
    await Product.updateOne({ _id: productId, 'variants._id': variantId }, { $inc: { 'variants.$.stock': -delta } });
  } catch (err) {
    logger.error(`No se pudo revertir el stock de ${productId}/${variantId} (delta ${delta}). Revisar a mano.`, err);
  }
}

function notify(product, variantId, before, after) {
  const variant = findVariant(product, variantId);
  const min = product.stockMin || 0;
  const visibleStock = publicStock(after);
  const visibleTotal = publicTotal(product.variants);
  const ids = { productId: String(product._id), variantId: String(variantId) };
  const flags = { lastUnits: isLastUnits(visibleStock, min), productLastUnits: isLastUnits(visibleTotal, min) };
  stockSocket.emitStockUpdated({
    staff: { ...ids, stock: after, productStock: productStock(product), ...flags },
    visitors: { ...ids, stock: visibleStock, productStock: visibleTotal, ...flags },
  });
  if (min > 0 && before > min && after <= min) {
    stockSocket.emitStockLow({
      productId: String(product._id),
      variantId: String(variantId),
      sku: variant.sku,
      name: product.name,
      label: variantLabel(variant),
      stock: after,
      stockMin: min,
    });
  }
}

/**
 * Registra un movimiento y cambia el stock.
 * Lo usa la API (register). Las cotizaciones usan applySale.
 *
 * @param {{ type, reason?, productId, variantId, quantity?, countedStock?, reference?, userId }} input
 */
async function applyMovement(input) {
  const { type, productId, variantId, reference = '', userId } = input;
  const reason = input.reason ?? DEFAULT_REASON[type];
  const { product, variant } = await loadProductAndVariant(productId, variantId);

  // 1) Validar el movimiento antes de tocar el stock (valores provisionales para la cantidad).
  const draft = new Movement({
    type,
    reason,
    productId,
    variantId,
    quantity: type === 'ajuste' ? 1 : input.quantity,
    stockAfter: 0,
    // Venta de mostrador: el precio lo pone el servidor, no quien vende.
    price: type === 'salida' ? product.price : null,
    reference,
    userId,
  });
  await draft.validate();

  // 2) Cambio atómico del stock.
  const { before, after, updated, delta } = await changeStock({ ...input, type, product, variant });

  // 3) Guardar el movimiento; si falla, se revierte el stock.
  draft.quantity = type === 'ajuste' ? delta : input.quantity;
  draft.stockAfter = after;
  let movement;
  try {
    movement = await draft.save();
  } catch (err) {
    await revertStock(productId, variantId, delta);
    throw err;
  }

  notify(updated, variantId, before, after);

  const finalVariant = findVariant(updated, variantId);
  return {
    movement,
    product: { _id: updated._id, sku: updated.sku, name: updated.name, stock: productStock(updated), stockMin: updated.stockMin },
    variant: { _id: finalVariant._id, sku: finalVariant.sku, label: variantLabel(finalVariant), stock: finalVariant.stock },
  };
}

/**
 * Venta de varios ítems: se descuentan todos o ninguno. La usa
 * quotations.service al pasar una cotización a "vendida".
 *
 *  1) Valida todos los movimientos sin tocar nada.
 *  2) Descuenta ítem por ítem (cada uno atómico). Si uno falla, devuelve lo
 *     que ya descontó.
 *  3) Guarda los movimientos juntos. Si falla, los borra y devuelve el stock.
 *  4) Avisa por socket solo cuando todo quedó guardado.
 *
 * @param {{ items: { productId, variantId, quantity, price }[], reason, reference, userId }} sale
 */
async function applySale({ items, reason, reference, userId }) {
  const lines = [];
  for (const { productId, variantId, quantity, price } of items) {
    const { product, variant } = await loadProductAndVariant(productId, variantId);
    const draft = new Movement({ type: 'salida', reason, productId, variantId, quantity, stockAfter: 0, price, reference, userId });
    await draft.validate();
    lines.push({ productId, variantId, quantity, product, variant, draft });
  }

  const done = [];
  try {
    for (const line of lines) {
      const change = await changeStock({ ...line, type: 'salida' });
      done.push({ ...line, ...change });
      line.draft.stockAfter = change.after;
    }
    await Movement.insertMany(lines.map((l) => l.draft));
  } catch (err) {
    await undoSale(done, lines);
    throw err;
  }

  for (const d of done) notify(d.updated, d.variantId, d.before, d.after);
}

async function undoSale(done, lines) {
  try {
    await Movement.deleteMany({ _id: { $in: lines.map((l) => l.draft._id) } });
  } catch (err) {
    logger.error(`No se pudieron borrar los movimientos de una venta fallida (${lines[0]?.draft.reference}). Revisar a mano.`, err);
  }
  for (const d of done) await revertStock(d.productId, d.variantId, d.delta);
}

/** Movimiento pedido desde la API: el vendedor solo puede registrar ventas. */
async function register(body, user) {
  if (user.role !== 'admin' && body.type !== 'salida') {
    throw AppError.forbidden('Tu rol solo puede registrar ventas (salidas).');
  }
  const { type, productId, variantId, quantity, countedStock, reference } = body;
  return applyMovement({ type, productId, variantId, quantity, countedStock, reference, userId: user.id });
}

/** Agrega producto, variante y usuario a una lista de movimientos (.lean()). */
async function present(movements) {
  const productIds = [...new Set(movements.map((m) => String(m.productId)))];
  const userIds = [...new Set(movements.map((m) => String(m.userId)))];
  const [products, users] = await Promise.all([
    Product.find({ _id: { $in: productIds } }).select('sku name variants').lean(),
    User.find({ _id: { $in: userIds } }).select('name').lean(),
  ]);
  const productById = new Map(products.map((p) => [String(p._id), p]));
  const userById = new Map(users.map((u) => [String(u._id), u]));

  return movements.map((m) => {
    const p = productById.get(String(m.productId));
    const v = findVariant(p, m.variantId);
    const u = userById.get(String(m.userId));
    return {
      _id: m._id,
      type: m.type,
      reason: m.reason,
      quantity: m.quantity,
      stockAfter: m.stockAfter,
      price: m.price ?? null,
      reference: m.reference,
      createdAt: m.createdAt,
      product: p ? { _id: p._id, name: p.name, sku: p.sku } : { _id: m.productId, name: '(producto eliminado)', sku: '' },
      variant: v ? { _id: v._id, sku: v.sku, label: variantLabel(v) } : { _id: m.variantId, sku: '', label: '(variante eliminada)' },
      user: u ? { _id: u._id, name: u.name } : { _id: m.userId, name: '(usuario eliminado)' },
    };
  });
}

/** GET /api/movements: más reciente primero, con filtros. */
async function list({ page, limit, from, to, type, productId }) {
  const filter = {};
  if (type) filter.type = type;
  if (productId) filter.productId = productId;
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = from;
    if (to) filter.createdAt.$lte = to;
  }
  const [items, total] = await Promise.all([
    Movement.find(filter).sort({ createdAt: -1, _id: -1 }).skip(toSkip({ page, limit })).limit(limit).lean(),
    Movement.countDocuments(filter),
  ]);
  return buildPage(await present(items), total, { page, limit });
}

/** GET /api/products/:id/kardex: historial cronológico (más antiguo primero). */
async function kardex(productId, { page, limit, variantId }) {
  const product = await Product.findById(productId).select('sku name stockMin variants').lean();
  if (!product) throw AppError.notFound('Producto no encontrado.', 'PRODUCT_NOT_FOUND');
  if (variantId && !findVariant(product, variantId)) {
    throw AppError.notFound('La variante no pertenece a este producto.', 'VARIANT_NOT_FOUND');
  }

  const filter = { productId };
  if (variantId) filter.variantId = variantId;
  const [items, total] = await Promise.all([
    Movement.find(filter).sort({ createdAt: 1, _id: 1 }).skip(toSkip({ page, limit })).limit(limit).lean(),
    Movement.countDocuments(filter),
  ]);

  return {
    product: {
      _id: product._id,
      sku: product.sku,
      name: product.name,
      stockMin: product.stockMin,
      stock: productStock(product),
      variants: product.variants.map((v) => ({ _id: v._id, sku: v.sku, label: variantLabel(v), stock: v.stock })),
    },
    ...buildPage(await present(items), total, { page, limit }),
  };
}

/** GET /api/products/alerts: variantes activas en o bajo el stock mínimo. */
async function lowStock() {
  const rows = await Product.aggregate([
    { $match: { active: true, stockMin: { $gt: 0 } } },
    { $unwind: '$variants' },
    { $match: { $expr: { $lte: ['$variants.stock', '$stockMin'] } } },
    { $sort: { 'variants.stock': 1, name: 1 } },
    { $project: { name: 1, stockMin: 1, variant: '$variants' } },
  ]);
  return rows.map((r) => ({
    productId: r._id,
    variantId: r.variant._id,
    sku: r.variant.sku,
    name: r.name,
    label: variantLabel(r.variant),
    stock: r.variant.stock,
    stockMin: r.stockMin,
  }));
}

/** Configuración del inventario que el frontend necesita para validar en pantalla. */
function settings() {
  return { allowNegativeStock: env.ALLOW_NEGATIVE_STOCK };
}

module.exports = { applyMovement, applySale, register, list, kardex, lowStock, settings, DEFAULT_REASON };
