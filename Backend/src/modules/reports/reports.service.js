/**
 * Reportes (solo lectura): stock mínimo, más vendidos, sin movimiento y
 * conversión de cotizaciones. Todo sale de los movimientos y las cotizaciones,
 * sin guardar resúmenes aparte que puedan quedar desactualizados.
 *
 * Los ingresos usan el precio guardado en cada venta. Las ventas anteriores a
 * que se guardara no se estiman con el precio de hoy (daría cifras falsas): se
 * informan aparte en unitsWithoutPrice.
 */
const { Types } = require('mongoose');
const { publicTotal } = require('../../utils/publicStock');
const Category = require('../categories/categories.model');
const Movement = require('../movements/movements.model');
const movementsService = require('../movements/movements.service');
const Product = require('../products/products.model');
const Quotation = require('../quotations/quotations.model');
const { DAY, toDay } = require('./reports.schema');

const { variantLabel } = Product;

const round = (n, decimals) => Number(n.toFixed(decimals));
const percent = (part, total) => (total > 0 ? round((part / total) * 100, 1) : null);
const sumBy = (list, key) => list.reduce((sum, x) => sum + x[key], 0);
const realStock = (p) => p.variants.reduce((sum, v) => sum + (v.stock || 0), 0);

async function categoryLookup() {
  const categories = await Category.find().select('name').lean();
  const byId = new Map(categories.map((c) => [String(c._id), { _id: c._id, name: c.name }]));
  return (id) => byId.get(String(id)) ?? null;
}

/** Variantes activas en o bajo su stock mínimo (los mismos datos que las alertas del panel). */
async function lowStock({ categoryId }) {
  const [alerts, categoryOf] = await Promise.all([movementsService.lowStock(), categoryLookup()]);
  const products = await Product.find({ _id: { $in: alerts.map((a) => a.productId) } }).select('categoryId').lean();
  const categoryIdOf = new Map(products.map((p) => [String(p._id), String(p.categoryId)]));

  const items = alerts
    .map((a) => ({ ...a, categoryId: categoryIdOf.get(String(a.productId)) }))
    .filter((a) => !categoryId || a.categoryId === categoryId)
    .map(({ categoryId: id, ...a }) => ({ ...a, category: categoryOf(id), missing: a.stockMin - a.stock }));
  return { items, summary: { variants: items.length, outOfStock: items.filter((i) => i.stock <= 0).length } };
}

/**
 * Cuánto cambió el stock de cada producto dentro del período y después de él.
 * Sirve para reconstruir el stock al inicio y al final sin guardarlo.
 */
async function stockChanges(productIds, from, to) {
  // La salida guarda la cantidad en positivo; entrada y ajuste ya traen su signo.
  const delta = { $cond: [{ $eq: ['$type', 'salida'] }, { $multiply: ['$quantity', -1] }, '$quantity'] };
  const rows = await Movement.aggregate([
    { $match: { productId: { $in: productIds }, createdAt: { $gte: from } } },
    {
      $group: {
        _id: '$productId',
        during: { $sum: { $cond: [{ $lte: ['$createdAt', to] }, delta, 0] } },
        after: { $sum: { $cond: [{ $gt: ['$createdAt', to] }, delta, 0] } },
      },
    },
  ]);
  return new Map(rows.map((r) => [String(r._id), r]));
}

/** Veces que se vendió el stock promedio (inicio y fin del período) en ese tiempo. */
function rotationOf(units, stockNow, { during, after }) {
  const end = stockNow - after;
  const start = end - during;
  const average = (start + end) / 2;
  return average > 0 ? round(units / average, 2) : null;
}

/** Suma en centavos enteros, para no arrastrar errores de decimales. */
const REVENUE_CENTS = {
  $sum: { $multiply: [{ $round: [{ $multiply: [{ $ifNull: ['$price', 0] }, 100] }, 0] }, '$quantity'] },
};
const UNITS_WITHOUT_PRICE = { $sum: { $cond: [{ $eq: [{ $ifNull: ['$price', null] }, null] }, '$quantity', 0] } };

/** Ingresos en dólares; null si ninguna de esas ventas guardó su precio. */
const revenueOf = ({ units, revenueCents, unitsWithoutPrice }) =>
  units > 0 && unitsWithoutPrice === units ? null : revenueCents / 100;

async function bestSellers({ from, to, categoryId, limit }) {
  const match = { type: 'salida', createdAt: { $gte: from, $lte: to } };
  if (categoryId) {
    match.productId = { $in: await Product.distinct('_id', { categoryId: new Types.ObjectId(categoryId) }) };
  }

  const rows = await Movement.aggregate([
    { $match: match },
    {
      $group: {
        _id: { productId: '$productId', variantId: '$variantId' },
        units: { $sum: '$quantity' },
        sales: { $sum: 1 },
        quotationUnits: { $sum: { $cond: [{ $eq: ['$reason', 'cotizacion'] }, '$quantity', 0] } },
        revenueCents: REVENUE_CENTS,
        unitsWithoutPrice: UNITS_WITHOUT_PRICE,
      },
    },
    { $sort: { units: -1, _id: 1 } },
    {
      $group: {
        _id: '$_id.productId',
        units: { $sum: '$units' },
        sales: { $sum: '$sales' },
        quotationUnits: { $sum: '$quotationUnits' },
        revenueCents: { $sum: '$revenueCents' },
        unitsWithoutPrice: { $sum: '$unitsWithoutPrice' },
        variants: { $push: { variantId: '$_id.variantId', units: '$units' } },
      },
    },
    { $sort: { units: -1, sales: -1, _id: 1 } },
  ]);

  const top = rows.slice(0, limit);
  const topIds = top.map((r) => r._id);
  const [products, changes, categoryOf] = await Promise.all([
    Product.find({ _id: { $in: topIds } }).select('sku name categoryId variants').lean(),
    stockChanges(topIds, from, to),
    categoryLookup(),
  ]);
  const productById = new Map(products.map((p) => [String(p._id), p]));
  // Si el período llega al futuro, solo cuentan los días transcurridos.
  const days = Math.max(1, Math.ceil((Math.min(to.getTime(), Date.now()) - from.getTime()) / DAY));

  const items = top.map((r) => {
    const p = productById.get(String(r._id));
    const stock = p ? realStock(p) : 0;
    return {
      productId: r._id,
      sku: p?.sku ?? '',
      name: p?.name ?? '(producto eliminado)',
      category: p ? categoryOf(p.categoryId) : null,
      units: r.units,
      sales: r.sales,
      quotationUnits: r.quotationUnits,
      revenue: revenueOf(r),
      unitsWithoutPrice: r.unitsWithoutPrice,
      stock,
      perDay: round(r.units / days, 2),
      coverageDays: stock > 0 ? Math.floor((stock * days) / r.units) : 0,
      rotation: rotationOf(r.units, stock, changes.get(String(r._id))),
      variants: r.variants.map(({ variantId, units }) => {
        const v = p?.variants.find((x) => String(x._id) === String(variantId));
        return { variantId, sku: v?.sku ?? '', label: v ? variantLabel(v) : '(variante eliminada)', units };
      }),
    };
  });

  const totals = {
    units: sumBy(rows, 'units'),
    revenueCents: sumBy(rows, 'revenueCents'),
    unitsWithoutPrice: sumBy(rows, 'unitsWithoutPrice'),
  };
  return {
    from: toDay(from),
    to: toDay(to),
    days,
    items,
    summary: {
      units: totals.units,
      sales: sumBy(rows, 'sales'),
      products: rows.length,
      revenue: revenueOf(totals),
      unitsWithoutPrice: totals.unitsWithoutPrice,
    },
  };
}

/**
 * Productos activos con stock que nadie ha comprado en los últimos `days` días.
 *
 * "Sin movimiento" se mide por VENTAS: una reposición o un conteo no significan
 * que el producto se venda. Un producto creado dentro del plazo no aparece,
 * porque aún no tuvo ese tiempo para venderse.
 */
async function noSales({ days, categoryId }) {
  const now = Date.now();
  const since = new Date(now - days * DAY);
  const filter = { active: true, createdAt: { $lte: since }, 'variants.stock': { $gt: 0 } };
  if (categoryId) filter.categoryId = categoryId;

  const [products, categoryOf] = await Promise.all([
    Product.find(filter).select('sku name categoryId cost variants createdAt').lean(),
    categoryLookup(),
  ]);
  const lastSales = await Movement.aggregate([
    { $match: { type: 'salida', productId: { $in: products.map((p) => p._id) } } },
    { $group: { _id: '$productId', at: { $max: '$createdAt' } } },
  ]);
  const lastSaleOf = new Map(lastSales.map((s) => [String(s._id), s.at]));

  const items = products
    .map((p) => {
      const lastSaleAt = lastSaleOf.get(String(p._id)) ?? null;
      // Un faltante en una variante no reduce lo que sí está en la percha.
      const stock = publicTotal(p.variants);
      return {
        productId: p._id,
        sku: p.sku,
        name: p.name,
        category: categoryOf(p.categoryId),
        stock,
        value: (Math.round((p.cost || 0) * 100) * stock) / 100,
        lastSaleAt,
        daysWithoutSale: Math.floor((now - (lastSaleAt ?? p.createdAt).getTime()) / DAY),
      };
    })
    .filter((i) => !i.lastSaleAt || i.lastSaleAt < since)
    .sort((a, b) => b.value - a.value || b.daysWithoutSale - a.daysWithoutSale || a.name.localeCompare(b.name, 'es'));

  return {
    days,
    since: toDay(since),
    items,
    summary: { products: items.length, units: sumBy(items, 'stock'), value: round(sumBy(items, 'value'), 2) },
  };
}

/** Qué pasó con las cotizaciones CREADAS en el período (aunque se vendieran después). */
async function conversion({ from, to }) {
  const rows = await Quotation.aggregate([
    { $match: { createdAt: { $gte: from, $lte: to } } },
    {
      $project: {
        status: 1,
        total: 1,
        createdAt: 1,
        sold: { $last: { $filter: { input: '$history', cond: { $eq: ['$$this.status', 'vendida'] } } } },
      },
    },
    {
      $group: {
        _id: '$status',
        count: { $sum: 1 },
        amount: { $sum: '$total' },
        averageMs: { $avg: { $subtract: ['$sold.at', '$createdAt'] } },
      },
    },
  ]);

  const byStatus = Object.fromEntries(Quotation.STATUSES.map((s) => [s, 0]));
  for (const r of rows) byStatus[r._id] = r.count;
  const total = sumBy(rows, 'count');
  const sold = rows.find((r) => r._id === 'vendida');

  return {
    from: toDay(from),
    to: toDay(to),
    total,
    byStatus,
    conversionRate: percent(byStatus.vendida, total),
    closedRate: percent(byStatus.vendida, byStatus.vendida + byStatus.cancelada),
    quotedAmount: round(sumBy(rows, 'amount'), 2),
    soldAmount: round(sold?.amount ?? 0, 2),
    averageHoursToSale: sold?.averageMs == null ? null : round(sold.averageMs / (60 * 60 * 1000), 1),
  };
}

module.exports = { lowStock, bestSellers, noSales, conversion };
