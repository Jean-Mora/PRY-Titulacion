/**
 * Reportes: stock mínimo, más vendidos, sin movimiento y conversión.
 * Las fechas se escriben directo en la base para simular ventas pasadas.
 */
const request = require('supertest');
const { createApp } = require('../../src/app');
const { Category, Product, Movement, Quotation } = require('../../src/models');
const { useTestDB } = require('../helpers/db');
const { loginAs } = require('../helpers/factories');

useTestDB();

const app = createApp({ loginRateLimit: 1000 });
const DAY = 24 * 60 * 60 * 1000;
const ago = (days) => new Date(Date.now() - days * DAY);

let admin;
let adminId;
let utiles;
let arte;

beforeEach(async () => {
  const session = await loginAs('admin');
  admin = session.authHeader;
  adminId = session.user._id;
  utiles = await Category.create({ name: 'Útiles' });
  arte = await Category.create({ name: 'Arte' });
});

const report = async (name, query = {}) => {
  const res = await request(app).get(`/api/reports/${name}`).query(query).set('Authorization', admin);
  expect(res.status).toBe(200);
  return res.body;
};

/** Producto creado hace `createdDaysAgo` días. */
async function product(sku, { category = utiles, stock = 0, created = 100, ...data } = {}) {
  const p = await Product.create({ sku, name: `Producto ${sku}`, categoryId: category._id, price: 1, variants: [{ sku, stock }], ...data });
  await Product.collection.updateOne({ _id: p._id }, { $set: { createdAt: ago(created) } });
  return p;
}

/** Movimiento con fecha; no cambia el stock (se fija al crear el producto). */
const moveAt = (p, when, quantity, { type = 'salida', reason = 'venta', variant = 0, price } = {}) =>
  Movement.collection.insertOne({
    type, reason, quantity, productId: p._id, variantId: p.variants[variant]._id, stockAfter: 0, reference: '', userId: adminId,
    createdAt: when instanceof Date ? when : ago(when),
    ...(price === undefined ? {} : { price }), // sin el campo = venta anterior a que se guardara
  });

describe('acceso', () => {
  test.each(['stock-minimo', 'mas-vendidos', 'sin-movimiento', 'conversion'])('%s: solo admin', async (name) => {
    const seller = (await loginAs('vendedor')).authHeader;
    expect((await request(app).get(`/api/reports/${name}`)).status).toBe(401);
    expect((await request(app).get(`/api/reports/${name}`).set('Authorization', seller)).status).toBe(403);
  });

  test('un reporte desconocido → 404', async () => {
    expect((await request(app).get('/api/reports/ganancias').set('Authorization', admin)).status).toBe(404);
  });
});

describe('stock-minimo', () => {
  beforeEach(async () => {
    await product('LAP', { stock: 2, stockMin: 5 });
    await product('TEM', { stock: -1, stockMin: 3, category: arte });
    await product('CUA', { stock: 50, stockMin: 5 });
    await product('OFF', { stock: 0, stockMin: 5, active: false });
  });

  test('variantes en o bajo su mínimo, con lo que falta para reponer', async () => {
    const { items, summary } = await report('stock-minimo');
    expect(items.map((i) => [i.sku, i.category.name, i.stock, i.stockMin, i.missing])).toEqual([['TEM', 'Arte', -1, 3, 4], ['LAP', 'Útiles', 2, 5, 3]]);
    expect(items[0]).not.toHaveProperty('categoryId');
    expect(summary).toEqual({ variants: 2, outOfStock: 1 });
  });

  test('filtra por categoría', async () => {
    expect((await report('stock-minimo', { categoryId: String(utiles._id) })).items.map((i) => i.sku)).toEqual(['LAP']);
  });
});

describe('mas-vendidos', () => {
  test('ordena por unidades, suma variantes y separa lo que vino de cotizaciones', async () => {
    const cua = await product('CUA', { variants: [{ sku: 'CUA-AZ', color: 'Azul', stock: 10 }, { sku: 'CUA-RO', color: 'Rojo', stock: 5 }] });
    const lap = await product('LAP', { stock: 100 });
    await moveAt(cua, 2, 4);
    await moveAt(cua, 3, 9, { variant: 1, reason: 'cotizacion' });
    await moveAt(lap, 1, 5);
    // No son ventas del período:
    await moveAt(lap, 1, 500, { type: 'entrada', reason: 'compra' });
    await moveAt(lap, 1, 80, { type: 'ajuste', reason: 'conteo' });
    await moveAt(lap, 45, 300);

    const { items, summary, days } = await report('mas-vendidos');

    expect(days).toBe(30);
    expect(items.map((i) => [i.sku, i.units, i.sales, i.quotationUnits])).toEqual([['CUA', 13, 2, 9], ['LAP', 5, 1, 0]]);
    expect(items[0].variants.map((v) => [v.label, v.units])).toEqual([['Rojo', 9], ['Azul', 4]]);
    expect(items[0]).toMatchObject({ category: { name: 'Útiles' }, stock: 15 });
    expect(summary).toMatchObject({ units: 18, sales: 3, products: 2 });
  });

  test('ritmo de venta y días de cobertura', async () => {
    const p = await product('LAP', { stock: 20 });
    const empty = await product('GOM', { stock: -3 });
    await moveAt(p, 1, 60); // 60 en 30 días = 2 al día → 20 alcanzan para 10 días
    await moveAt(empty, 1, 10);
    const { items } = await report('mas-vendidos');
    expect(items[0]).toMatchObject({ perDay: 2, coverageDays: 10 });
    expect(items[1]).toMatchObject({ stock: -3, coverageDays: 0 });
  });

  test('rotación con el stock promedio del período, reconstruido desde los movimientos', async () => {
    // Hace 60 días entraron 100; en el período salieron 60; después de él entraron 10. Hoy hay 50.
    const p = await product('LAP', { stock: 50 });
    await moveAt(p, 60, 100, { type: 'entrada', reason: 'compra' });
    await moveAt(p, 20, 60);
    await moveAt(p, 2, 10, { type: 'entrada', reason: 'compra' });
    const day = (d) => new Date(ago(d).getTime() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const { items } = await report('mas-vendidos', { from: day(30), to: day(10) });
    // Inicio 100, fin 40 → promedio 70 → 60 / 70
    expect(items[0].rotation).toBe(0.86);
  });

  test('rotación null si el stock promedio no es positivo', async () => {
    const p = await product('LAP', { stock: -5 });
    await moveAt(p, 1, 5);
    expect((await report('mas-vendidos')).items[0].rotation).toBeNull();
  });

  test('ingresos con el precio de cada venta, no con el actual', async () => {
    const p = await product('LAP', { price: 50, stock: 5, variants: [{ sku: 'LAP-A', color: 'A', stock: 5 }, { sku: 'LAP-B', color: 'B', stock: 5 }] });
    await moveAt(p, 5, 3, { price: 0.1 }); // 0,30
    await moveAt(p, 4, 7, { price: 0.35, variant: 1, reason: 'cotizacion' }); // 2,45
    await moveAt(p, 3, 100, { type: 'entrada', reason: 'compra', price: null });
    const { items, summary } = await report('mas-vendidos');
    expect(items[0]).toMatchObject({ units: 10, revenue: 2.75, unitsWithoutPrice: 0 });
    expect(summary).toEqual({ units: 10, sales: 2, products: 1, revenue: 2.75, unitsWithoutPrice: 0 });
  });

  test('las ventas antiguas sin precio se informan aparte y no se estiman', async () => {
    const mixed = await product('MIX', { price: 1 });
    const old = await product('OLD', { price: 1 });
    const gift = await product('GIF', { price: 1 });
    await moveAt(mixed, 9, 20);
    await moveAt(mixed, 1, 2, { price: 1.5 });
    await moveAt(old, 9, 4);
    await moveAt(gift, 1, 1, { price: 0 });
    const { items, summary } = await report('mas-vendidos');
    expect(items.map((i) => [i.sku, i.revenue, i.unitsWithoutPrice])).toEqual([['MIX', 3, 20], ['OLD', null, 4], ['GIF', 0, 0]]);
    expect(summary).toMatchObject({ revenue: 3, unitsWithoutPrice: 24 });
  });

  test('límite, categoría y resumen de todo el período', async () => {
    const products = await Promise.all(['A', 'B', 'C'].map((s) => product(`P${s}`, { stock: 5 })));
    const other = await product('TEM', { category: arte });
    await Promise.all(products.map((p, i) => moveAt(p, 1, i + 1)));
    await moveAt(other, 1, 50);

    const top = await report('mas-vendidos', { limit: 1, categoryId: String(utiles._id) });
    expect(top.items.map((i) => i.sku)).toEqual(['PC']);
    expect(top.summary).toMatchObject({ units: 6, sales: 3, products: 3 });
  });

  test('las fechas se toman en hora de Ecuador', async () => {
    const p = await product('LAP');
    await moveAt(p, new Date('2026-12-02T23:30:00-05:00'), 1);
    await moveAt(p, new Date('2026-12-03T00:10:00-05:00'), 10);
    expect((await report('mas-vendidos', { from: '2026-12-02', to: '2026-12-02' })).summary.units).toBe(1);
    expect((await report('mas-vendidos', { from: '2026-12-03', to: '2026-12-03' })).summary.units).toBe(10);
  });

  test('las fechas de la respuesta son días de Ecuador', async () => {
    expect(await report('mas-vendidos', { from: '2026-12-02', to: '2026-12-04' })).toMatchObject({ from: '2026-12-02', to: '2026-12-04' });
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil' }).format(new Date());
    expect((await report('conversion')).to).toBe(today);
  });

  test('sin ventas → lista vacía', async () => {
    expect(await report('mas-vendidos')).toMatchObject({ items: [], summary: { units: 0, sales: 0, products: 0, revenue: 0, unitsWithoutPrice: 0 } });
  });

  test.each([{ from: '2026-12-05', to: '2026-12-01' }, { from: 'ayer' }, { limit: 0 }, { limit: 500 }, { categoryId: 'x' }])('%j → 400', async (query) => {
    expect((await request(app).get('/api/reports/mas-vendidos').query(query).set('Authorization', admin)).status).toBe(400);
  });

  test('parámetros vacíos = valores por defecto', async () => {
    expect((await report('mas-vendidos', { from: '', to: '', limit: '', categoryId: '' })).days).toBe(30);
  });
});

describe('sin-movimiento', () => {
  test('activos con stock que no se venden, primero los de más dinero detenido', async () => {
    const never = await product('NUN', { stock: 10, cost: 0.35 });
    const old = await product('VIE', { stock: 4, cost: 5 });
    await moveAt(old, 40, 1);
    await moveAt(old, 70, 1);
    const sold = await product('VEN', { stock: 9, cost: 9 });
    await moveAt(sold, 3, 1);
    await product('CERO', { stock: 0 });
    await product('NUEVO', { stock: 8, created: 5 });
    await product('INAC', { stock: 8, active: false });
    // Reponer o contar no es vender:
    await moveAt(never, 1, 10, { type: 'entrada', reason: 'compra' });

    const { items, summary, days } = await report('sin-movimiento');

    expect(days).toBe(30);
    expect(items.map((i) => [i.sku, i.stock, i.value, i.daysWithoutSale])).toEqual([['VIE', 4, 20, 40], ['NUN', 10, 3.5, 100]]);
    expect(items[0].lastSaleAt).toEqual(expect.any(String));
    expect(items[1].lastSaleAt).toBeNull();
    expect(summary).toEqual({ products: 2, units: 14, value: 23.5 });
  });

  test('plazo y categoría configurables', async () => {
    const p = await product('LAP', { stock: 5 });
    await product('TEM', { stock: 5, category: arte });
    await moveAt(p, 10, 1);
    expect((await report('sin-movimiento', { days: 7 })).items).toHaveLength(2);
    expect((await report('sin-movimiento', { days: 15 })).items.map((i) => i.sku)).toEqual(['TEM']);
    expect((await report('sin-movimiento', { days: 7, categoryId: String(utiles._id) })).items.map((i) => i.sku)).toEqual(['LAP']);
  });

  test('un faltante en una variante no resta lo que hay de otra', async () => {
    await product('CUA', { cost: 1, variants: [{ sku: 'CUA-A', color: 'A', stock: 6 }, { sku: 'CUA-B', color: 'B', stock: -4 }] });
    expect((await report('sin-movimiento')).items[0]).toMatchObject({ stock: 6, value: 6 });
  });

  test.each([0, 366, 1.5, 'mes'])('days=%s → 400', async (days) => {
    expect((await request(app).get('/api/reports/sin-movimiento').query({ days }).set('Authorization', admin)).status).toBe(400);
  });
});

describe('conversion', () => {
  let n = 0;
  async function quotation(status, price, { created = 3, soldAfterHours } = {}) {
    n += 1;
    const p = { productId: adminId, variantId: adminId, name: 'X', price, quantity: 1 };
    const q = await Quotation.create({ code: `T-${n}`, customer: { name: 'Ana', phone: '0991234567' }, items: [p] });
    const createdAt = ago(created);
    const history = [{ status: 'recibida', at: createdAt }];
    if (soldAfterHours) history.push({ status: 'vendida', at: new Date(createdAt.getTime() + soldAfterHours * 3600_000) });
    await Quotation.collection.updateOne({ _id: q._id }, { $set: { status, createdAt, history } });
  }

  test('cuenta por estado, tasas, montos y tiempo hasta la venta', async () => {
    await quotation('vendida', 10.1, { soldAfterHours: 2 });
    await quotation('vendida', 20.2, { soldAfterHours: 5 });
    await quotation('cancelada', 5);
    await quotation('recibida', 1);
    await quotation('confirmada', 2);
    await quotation('confirmada', 2);
    await quotation('vendida', 999, { created: 60, soldAfterHours: 1 }); // fuera del período

    expect(await report('conversion')).toMatchObject({
      total: 6,
      byStatus: { recibida: 1, confirmada: 2, vendida: 2, cancelada: 1 },
      conversionRate: 33.3,
      closedRate: 66.7,
      quotedAmount: 40.3,
      soldAmount: 30.3,
      averageHoursToSale: 3.5,
    });
  });

  test('sin cotizaciones las tasas son null, no 0', async () => {
    expect(await report('conversion')).toMatchObject({
      total: 0, byStatus: { recibida: 0, confirmada: 0, vendida: 0, cancelada: 0 },
      conversionRate: null, closedRate: null, quotedAmount: 0, soldAmount: 0, averageHoursToSale: null,
    });
  });
});
