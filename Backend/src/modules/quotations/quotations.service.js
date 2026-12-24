/**
 * Cotizaciones: armar, editar, cambiar de estado y convertir en venta.
 * No conoce req ni res.
 *
 * Reglas (Arquitectura §5):
 *  - Los ítems copian nombre y precio al agregarse; un cambio de precio
 *    posterior no altera lo que ya se le ofreció al cliente.
 *  - recibida → confirmada → vendida, o cancelada desde recibida o
 *    confirmada. vendida y cancelada son finales y ya no se editan.
 *  - Pasar a vendida genera una salida por ítem: todas o ninguna. Si algo
 *    falla, la cotización vuelve a confirmada.
 */
const AppError = require('../../utils/AppError');
const logger = require('../../utils/logger');
const { toSkip, buildPage } = require('../../utils/pagination');
const { searchWords } = require('../../utils/searchRegex');
const Product = require('../products/products.model');
const User = require('../users/users.model');
const movementsService = require('../movements/movements.service');
const { nextCode } = require('./quotations.counter');
const Quotation = require('./quotations.model');

const { variantLabel } = Product;
const { STATUS_TRANSITIONS, canTransition } = Quotation;

const isOpen = (status) => STATUS_TRANSITIONS[status].length > 0;
const itemKey = (i) => `${i.productId}/${i.variantId}`;

const changedByOther = () =>
  AppError.conflict('Otra persona acaba de cambiar esta cotización. Recarga la página e inténtalo de nuevo.', 'QUOTATION_CHANGED');

async function findOrFail(id) {
  const quotation = await Quotation.findById(id);
  if (!quotation) throw AppError.notFound('Cotización no encontrada.', 'QUOTATION_NOT_FOUND');
  return quotation;
}

async function loadProducts(items) {
  const products = await Product.find({ _id: { $in: items.map((i) => i.productId) } }).select('sku name price active variants').lean();
  return new Map(products.map((p) => [String(p._id), p]));
}

const variantOf = (product, variantId) => product?.variants.find((v) => String(v._id) === String(variantId));

/**
 * Convierte lo que pide el cliente ({ productId, variantId, quantity }) en
 * ítems con nombre y precio copiados. `previous` son los ítems que ya tenía:
 * conservan su precio acordado y solo cambia la cantidad.
 */
async function buildItems(input, previous = []) {
  // La misma variante dos veces = un solo ítem con la suma.
  const requested = new Map();
  for (const i of input) {
    const found = requested.get(itemKey(i));
    if (found) found.quantity += i.quantity;
    else requested.set(itemKey(i), { ...i });
  }

  const kept = new Map(previous.map((i) => [itemKey(i), i.toObject()]));
  const products = await loadProducts([...requested.values()]);

  return [...requested.entries()].map(([key, { productId, variantId, quantity }]) => {
    if (kept.has(key)) return { ...kept.get(key), quantity };

    const product = products.get(String(productId));
    if (!product) throw AppError.notFound('Uno de los productos no existe.', 'PRODUCT_NOT_FOUND');
    if (!product.active) throw AppError.badRequest(`"${product.name}" está inactivo y no se puede cotizar.`, undefined, 'PRODUCT_INACTIVE');
    const variant = variantOf(product, variantId);
    if (!variant) throw AppError.notFound(`La variante elegida no pertenece a "${product.name}".`, 'VARIANT_NOT_FOUND');
    return { productId, variantId, sku: variant.sku, name: product.name, label: variantLabel(variant), price: product.price, quantity };
  });
}

/** Forma pública de varias cotizaciones (documentos u objetos .lean()). */
async function present(quotations, { detail = false } = {}) {
  const userIds = quotations.flatMap((q) => [q.createdBy, ...(detail ? q.history.map((h) => h.userId) : [])]).filter(Boolean);
  const [users, products] = await Promise.all([
    User.find({ _id: { $in: userIds } }).select('name').lean(),
    detail ? loadProducts(quotations.flatMap((q) => [...q.items])) : null,
  ]);
  const names = new Map(users.map((u) => [String(u._id), u.name]));
  const user = (id) => (id ? { _id: id, name: names.get(String(id)) ?? '(usuario eliminado)' } : null);

  return quotations.map((q) => ({
    _id: q._id,
    code: q.code,
    customer: { name: q.customer.name, phone: q.customer.phone },
    items: q.items.map((i) => ({
      productId: i.productId,
      variantId: i.variantId,
      sku: i.sku,
      name: i.name,
      label: i.label,
      price: i.price,
      quantity: i.quantity,
      subtotal: (Math.round(i.price * 100) * i.quantity) / 100,
      // Stock actual de la variante; null si ya no existe.
      ...(detail ? { stock: variantOf(products.get(String(i.productId)), i.variantId)?.stock ?? null } : {}),
    })),
    total: q.total,
    status: q.status,
    nextStatuses: STATUS_TRANSITIONS[q.status],
    ...(detail ? { history: q.history.map((h) => ({ status: h.status, at: h.at, user: user(h.userId) })) } : {}),
    createdBy: user(q.createdBy),
    createdAt: q.createdAt,
    updatedAt: q.updatedAt,
  }));
}

async function presentOne(quotation) {
  const [result] = await present([quotation], { detail: true });
  return result;
}

async function list({ page, limit, status, q, from, to }) {
  const filter = {};
  if (status) filter.status = status;
  if (from || to) filter.createdAt = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };

  const words = searchWords(q);
  if (words.length > 0) {
    filter.$or = [{ $and: words.map((rx) => ({ $or: [{ code: rx }, { 'customer.name': rx }, { 'customer.phone': rx }] })) }];
    // Teléfono escrito con otro formato: "0991234567" encuentra "099 123-4567".
    if (/^[\d\s+().-]+$/.test(q)) {
      const digits = q.replace(/\D/g, '');
      if (digits.length >= 3) filter.$or.push({ 'customer.phone': new RegExp([...digits].join('\\D*')) });
    }
  }

  const [items, total] = await Promise.all([
    Quotation.find(filter).sort({ createdAt: -1, _id: -1 }).skip(toSkip({ page, limit })).limit(limit).lean(),
    Quotation.countDocuments(filter),
  ]);
  return buildPage(await present(items), total, { page, limit });
}

async function getById(id) {
  return presentOne(await findOrFail(id));
}

async function create({ customer, items }, userId) {
  const built = await buildItems(items);
  const quotation = await Quotation.create({ code: await nextCode(), customer, items: built, createdBy: userId });
  return presentOne(quotation);
}

/**
 * Edita cliente e ítems. Se guarda solo si nadie la cambió desde que se leyó:
 * así no se altera una cotización que en ese instante se está vendiendo.
 */
async function update(id, { customer, items }) {
  const quotation = await findOrFail(id);
  if (!isOpen(quotation.status)) {
    throw AppError.conflict(`La cotización ${quotation.code} está ${quotation.status} y ya no se puede editar.`, 'QUOTATION_LOCKED');
  }
  const { status, updatedAt } = quotation;

  if (customer) quotation.customer = customer;
  if (items) quotation.items = await buildItems(items, quotation.items);
  await quotation.validate(); // recalcula el total

  const saved = await Quotation.findOneAndUpdate(
    { _id: id, status, updatedAt },
    { $set: { customer: quotation.customer, items: quotation.items, total: quotation.total } },
    { new: true },
  );
  if (!saved) throw changedByOther();
  return presentOne(saved);
}

/** Pasa de `from` a `to` solo si sigue en `from`: dos clics a la vez no la mueven dos veces. */
async function moveStatus(id, from, to, userId) {
  const moved = await Quotation.findOneAndUpdate(
    { _id: id, status: from },
    { $set: { status: to }, $push: { history: { status: to, userId, at: new Date() } } },
    { new: true },
  );
  if (!moved) throw changedByOther();
  return moved;
}

/** La venta no se pudo hacer: vuelve a confirmada y quita "vendida" del historial. */
async function undoSale(quotation) {
  try {
    await Quotation.updateOne({ _id: quotation._id, status: 'vendida' }, { $set: { status: 'confirmada' }, $pop: { history: 1 } });
  } catch (err) {
    logger.error(`No se pudo devolver ${quotation.code} a "confirmada" tras fallar la venta. Revisar a mano.`, err);
  }
}

async function sell(id, userId) {
  // Primero se reserva el estado: si llegan dos peticiones, solo una descuenta inventario.
  const quotation = await moveStatus(id, 'confirmada', 'vendida', userId);
  try {
    const products = await loadProducts([...quotation.items]);
    const missing = quotation.items.find((i) => !variantOf(products.get(String(i.productId)), i.variantId));
    if (missing) {
      throw AppError.conflict(
        `"${missing.name}" (${missing.sku || missing.label}) ya no existe en el inventario. Quítalo de la cotización para poder venderla.`,
        'ITEM_UNAVAILABLE',
      );
    }
    await movementsService.applySale({ items: quotation.items, reason: 'cotizacion', reference: quotation.code, userId });
  } catch (err) {
    await undoSale(quotation);
    throw err;
  }
  return quotation;
}

async function changeStatus(id, to, userId) {
  const quotation = await findOrFail(id);
  if (!canTransition(quotation.status, to)) {
    const next = STATUS_TRANSITIONS[quotation.status];
    throw AppError.conflict(
      `Una cotización ${quotation.status} no puede pasar a ${to}. ${next.length ? `Puede pasar a: ${next.join(', ')}.` : 'Es un estado final.'}`,
      'INVALID_TRANSITION',
    );
  }
  return presentOne(to === 'vendida' ? await sell(id, userId) : await moveStatus(id, quotation.status, to, userId));
}

module.exports = { list, getById, create, update, changeStatus };
