/**
 * Cotizaciones: crear, editar, listar, estados y conversión en venta.
 * Modo ESTRICTO de inventario (la venta se rechaza si no alcanza). El modo por
 * defecto se prueba en quotations-negative.test.js.
 */
process.env.ALLOW_NEGATIVE_STOCK = 'false';

const request = require('supertest');
const { createApp } = require('../../src/app');
const { Category, Product, Movement, Quotation } = require('../../src/models');
const stockSocket = require('../../src/sockets/stock');
const { useTestDB } = require('../helpers/db');
const { loginAs } = require('../helpers/factories');

useTestDB();

const app = createApp({ loginRateLimit: 1000 });

let seller;
let admin;
let notebook;
let pencil;

beforeEach(async () => {
  admin = (await loginAs('admin', { name: 'Ana Admin' })).authHeader;
  seller = (await loginAs('vendedor', { name: 'Víctor Vendedor' })).authHeader;
  const cat = await Category.create({ name: 'Útiles' });
  notebook = await Product.create({
    sku: 'CUA-100', name: 'Cuaderno', categoryId: cat._id, price: 1.1, cost: 0.6, stockMin: 5,
    variants: [{ sku: 'CUA-100-AZ', color: 'Azul', stock: 10 }, { sku: 'CUA-100-RO', color: 'Rojo', stock: 2 }],
  });
  pencil = await Product.create({ sku: 'LAP-1', name: 'Lápiz', categoryId: cat._id, price: 0.35, variants: [{ sku: 'LAP-1', stock: 20 }] });
});

afterEach(() => jest.restoreAllMocks());

const call = (method, path, body, auth = seller) => request(app)[method](`/api/quotations${path}`).set('Authorization', auth).send(body);
const line = (product, quantity, variant = 0) => ({ productId: String(product._id), variantId: String(product.variants[variant]._id), quantity });
const customer = { name: 'María Pérez', phone: '099 123-4567' };

async function quote(items = [line(notebook, 2), line(pencil, 3)], who = customer) {
  const res = await call('post', '', { customer: who, items });
  expect(res.status).toBe(201);
  return res.body.quotation;
}
const setStatus = (q, status, auth) => call('patch', `/${q._id}/status`, { status }, auth);
async function confirmed(items) {
  const q = await quote(items);
  expect((await setStatus(q, 'confirmada')).status).toBe(200);
  return q;
}
const stocks = async () => [
  ...(await Product.findById(notebook._id)).variants.map((v) => v.stock),
  (await Product.findById(pencil._id)).variants[0].stock,
];

describe('POST /api/quotations', () => {
  test('copia nombre, variante y precio, calcula el total y empieza en "recibida"', async () => {
    const q = await quote();
    expect(q).toMatchObject({
      code: expect.stringMatching(/^COT-\d{6}$/), customer, total: 3.25, status: 'recibida', nextStatuses: ['confirmada', 'cancelada'],
      createdBy: { name: 'Víctor Vendedor' },
    });
    expect(q.items).toEqual([
      { ...line(notebook, 2), sku: 'CUA-100-AZ', name: 'Cuaderno', label: 'Azul', price: 1.1, subtotal: 2.2, stock: 10 },
      { ...line(pencil, 3), sku: 'LAP-1', name: 'Lápiz', label: 'Única', price: 0.35, subtotal: 1.05, stock: 20 },
    ]);
    expect(q.history).toEqual([{ status: 'recibida', at: expect.any(String), user: { _id: expect.any(String), name: 'Víctor Vendedor' } }]);
    expect(JSON.stringify(q)).not.toMatch(/"(cost|stockMin)"/);
  });

  test('cotizar no descuenta inventario', async () => {
    await quote([line(notebook, 9)]);
    expect(await stocks()).toEqual([10, 2, 20]);
    expect(await Movement.countDocuments()).toBe(0);
  });

  test('códigos correlativos y sin repetir aunque se creen a la vez', async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => quote([line(pencil, 1)])));
    expect(new Set(results.map((q) => q.code)).size).toBe(8);
  });

  test('una variante repetida suma cantidades', async () => {
    const q = await quote([line(pencil, 2), line(pencil, 3)]);
    expect(q.items).toHaveLength(1);
    expect(q.items[0].quantity).toBe(5);
  });

  test.each([
    ['precio enviado por el cliente', () => ({ customer, items: [{ ...line(pencil, 1), price: 0.01 }] })],
    ['sin productos', () => ({ customer, items: [] })],
    ['cantidad 0', () => ({ customer, items: [line(pencil, 0)] })],
    ['cantidad decimal', () => ({ customer, items: [line(pencil, 1.5)] })],
    ['teléfono con letras', () => ({ customer: { ...customer, phone: 'llámame' }, items: [line(pencil, 1)] })],
    ['teléfono muy corto', () => ({ customer: { ...customer, phone: '12-34' }, items: [line(pencil, 1)] })],
    ['sin cliente', () => ({ items: [line(pencil, 1)] })],
    ['estado enviado por el cliente', () => ({ customer, items: [line(pencil, 1)], status: 'vendida' })],
  ])('%s → 400', async (_name, body) => {
    expect((await call('post', '', body())).status).toBe(400);
    expect(await Quotation.countDocuments()).toBe(0);
  });

  test('producto inactivo → 400; producto inexistente o variante ajena → 404', async () => {
    await Product.updateOne({ _id: pencil._id }, { active: false });
    const inactive = await call('post', '', { customer, items: [line(pencil, 1)] });
    expect([inactive.status, inactive.body.error.code]).toEqual([400, 'PRODUCT_INACTIVE']);

    const missing = await call('post', '', { customer, items: [{ ...line(pencil, 1), productId: '64b000000000000000000000' }] });
    expect([missing.status, missing.body.error.code]).toEqual([404, 'PRODUCT_NOT_FOUND']);

    const foreign = await call('post', '', { customer, items: [{ ...line(notebook, 1), variantId: String(pencil.variants[0]._id) }] });
    expect([foreign.status, foreign.body.error.code]).toEqual([404, 'VARIANT_NOT_FOUND']);
  });

  test('sin sesión → 401 en todas las rutas', async () => {
    expect((await request(app).get('/api/quotations')).status).toBe(401);
    expect((await request(app).post('/api/quotations').send({})).status).toBe(401);
  });
});

describe('PATCH /api/quotations/:id', () => {
  test('lo que ya estaba conserva su precio; lo nuevo toma el actual', async () => {
    const q = await quote([line(notebook, 2)]);
    await Product.updateOne({ _id: notebook._id }, { price: 9, name: 'Cuaderno caro' });

    const res = await call('patch', `/${q._id}`, { items: [line(notebook, 5), line(notebook, 1, 1)] });

    expect(res.status).toBe(200);
    expect(res.body.quotation.items.map((i) => [i.name, i.label, i.price, i.quantity])).toEqual([
      ['Cuaderno', 'Azul', 1.1, 5],
      ['Cuaderno caro', 'Rojo', 9, 1],
    ]);
    expect(res.body.quotation.total).toBe(14.5);
  });

  test('cambia solo el cliente; se puede editar una confirmada', async () => {
    const q = await confirmed();
    const res = await call('patch', `/${q._id}`, { customer: { name: 'Juan', phone: '+593 98 765 4321' } });
    expect(res.status).toBe(200);
    expect(res.body.quotation).toMatchObject({ customer: { name: 'Juan', phone: '+593 98 765 4321' }, total: 3.25, status: 'confirmada' });
    expect(res.body.quotation.items).toHaveLength(2);
  });

  test('un producto que se desactivó después se puede conservar en la cotización', async () => {
    const q = await quote([line(pencil, 1)]);
    await Product.updateOne({ _id: pencil._id }, { active: false });
    expect((await call('patch', `/${q._id}`, { items: [line(pencil, 4)] })).status).toBe(200);
  });

  test.each(['vendida', 'cancelada'])('una %s ya no se edita → 409 QUOTATION_LOCKED', async (status) => {
    const q = await confirmed();
    await setStatus(q, status);
    const res = await call('patch', `/${q._id}`, { customer: { name: 'Otro', phone: '0999999999' } });
    expect([res.status, res.body.error.code]).toEqual([409, 'QUOTATION_LOCKED']);
  });

  test('si otra persona la cambió mientras tanto → 409 QUOTATION_CHANGED y no se pisa', async () => {
    const q = await quote();
    const original = Quotation.prototype.validate;
    jest.spyOn(Quotation.prototype, 'validate').mockImplementationOnce(async function interrupted(...args) {
      await Quotation.updateOne({ _id: q._id }, { $set: { 'customer.name': 'Cambio ajeno' } });
      return original.apply(this, args);
    });
    const res = await call('patch', `/${q._id}`, { customer: { name: 'Mi cambio', phone: '0999999999' } });
    expect([res.status, res.body.error.code]).toEqual([409, 'QUOTATION_CHANGED']);
    expect((await Quotation.findById(q._id)).customer.name).toBe('Cambio ajeno');
  });

  test('cuerpo vacío → 400; inexistente → 404', async () => {
    const q = await quote();
    expect((await call('patch', `/${q._id}`, {})).status).toBe(400);
    expect((await call('patch', '/64b000000000000000000000', { customer })).status).toBe(404);
  });
});

describe('PATCH /api/quotations/:id/status', () => {
  test.each([
    ['recibida', 'vendida'],
    ['recibida', 'recibida'],
    ['vendida', 'cancelada'],
    ['vendida', 'vendida'],
    ['cancelada', 'confirmada'],
  ])('%s → %s no se permite (409 INVALID_TRANSITION)', async (from, to) => {
    const q = await quote();
    if (from !== 'recibida') await Quotation.updateOne({ _id: q._id }, { status: from });
    const res = await setStatus(q, to);
    expect([res.status, res.body.error.code]).toEqual([409, 'INVALID_TRANSITION']);
    expect(await Movement.countDocuments()).toBe(0);
  });

  test('confirmar y cancelar no tocan el inventario y quedan en el historial con quién lo hizo', async () => {
    const q = await confirmed();
    const res = await setStatus(q, 'cancelada', admin);
    expect(res.body.quotation).toMatchObject({ status: 'cancelada', nextStatuses: [] });
    expect(res.body.quotation.history.map((h) => [h.status, h.user.name])).toEqual([
      ['recibida', 'Víctor Vendedor'], ['confirmada', 'Víctor Vendedor'], ['cancelada', 'Ana Admin'],
    ]);
    expect(await stocks()).toEqual([10, 2, 20]);
  });

  test('estado desconocido → 400', async () => {
    expect((await setStatus(await quote(), 'pagada')).status).toBe(400);
  });
});

describe('vender una cotización', () => {
  test('descuenta cada ítem, registra las salidas en el kárdex y avisa por socket', async () => {
    const updated = jest.spyOn(stockSocket, 'emitStockUpdated');
    const low = jest.spyOn(stockSocket, 'emitStockLow');
    const q = await confirmed([line(notebook, 6), line(notebook, 1, 1), line(pencil, 3)]);

    const res = await setStatus(q, 'vendida');

    expect(res.status).toBe(200);
    expect(res.body.quotation).toMatchObject({ status: 'vendida', nextStatuses: [] });
    expect(res.body.quotation.items.map((i) => i.stock)).toEqual([4, 1, 17]);
    expect(await stocks()).toEqual([4, 1, 17]);

    const movements = await Movement.find().sort({ _id: 1 }).lean();
    expect(movements.map((m) => [m.type, m.reason, m.quantity, m.stockAfter, m.reference])).toEqual([
      ['salida', 'cotizacion', 6, 4, q.code],
      ['salida', 'cotizacion', 1, 1, q.code],
      ['salida', 'cotizacion', 3, 17, q.code],
    ]);
    expect(updated).toHaveBeenCalledTimes(3);
    expect(low).toHaveBeenCalledTimes(1); // el azul cruzó su mínimo (10 → 4)
  });

  test('si a un ítem no le alcanza el stock: no se descuenta NINGUNO y sigue confirmada', async () => {
    const updated = jest.spyOn(stockSocket, 'emitStockUpdated');
    const q = await confirmed([line(notebook, 6), line(pencil, 3), line(notebook, 5, 1)]); // hay 2 rojos

    const res = await setStatus(q, 'vendida');

    expect([res.status, res.body.error.code]).toEqual([409, 'INSUFFICIENT_STOCK']);
    expect(res.body.error.message).toContain('Cuaderno (Rojo): hay 2 y se pidieron 5');
    expect(await stocks()).toEqual([10, 2, 20]);
    expect(await Movement.countDocuments()).toBe(0);
    expect(updated).not.toHaveBeenCalled();

    const after = (await call('get', `/${q._id}`)).body.quotation;
    expect(after.status).toBe('confirmada');
    expect(after.history.map((h) => h.status)).toEqual(['recibida', 'confirmada']);
  });

  test('tras corregir el stock se puede volver a intentar', async () => {
    const q = await confirmed([line(notebook, 5, 1)]);
    expect((await setStatus(q, 'vendida')).status).toBe(409);
    await Product.updateOne({ _id: notebook._id, 'variants._id': notebook.variants[1]._id }, { $set: { 'variants.$.stock': 5 } });
    expect((await setStatus(q, 'vendida')).status).toBe(200);
  });

  test('si fallan al guardarse los movimientos, todo vuelve a como estaba', async () => {
    const q = await confirmed();
    jest.spyOn(Movement, 'insertMany').mockImplementationOnce(async (docs) => {
      await docs[0].save(); // alcanzó a guardar uno antes de caerse
      throw new Error('se cayó la conexión');
    });
    expect((await setStatus(q, 'vendida')).status).toBe(500);
    expect(await stocks()).toEqual([10, 2, 20]);
    expect(await Movement.countDocuments()).toBe(0);
    expect((await Quotation.findById(q._id)).status).toBe('confirmada');
  });

  test('dos clics a la vez: se vende una sola vez', async () => {
    const q = await confirmed([line(notebook, 3)]);
    const results = await Promise.all([1, 2, 3, 4].map(() => setStatus(q, 'vendida')));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(3);
    expect(await stocks()).toEqual([7, 2, 20]);
    expect(await Movement.countDocuments()).toBe(1);
  });

  test('dos cotizaciones por las mismas unidades: solo una se vende', async () => {
    const [a, b] = [await confirmed([line(pencil, 1), line(notebook, 8)]), await confirmed([line(pencil, 1), line(notebook, 8)])];
    const results = await Promise.all([setStatus(a, 'vendida'), setStatus(b, 'vendida')]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await stocks()).toEqual([2, 2, 19]); // el lápiz de la rechazada se devolvió
  });

  test('un producto que ya no existe → 409 ITEM_UNAVAILABLE con su nombre; no cambia nada', async () => {
    const q = await confirmed();
    await Product.deleteOne({ _id: pencil._id });
    const res = await setStatus(q, 'vendida');
    expect([res.status, res.body.error.code]).toEqual([409, 'ITEM_UNAVAILABLE']);
    expect(res.body.error.message).toContain('"Lápiz" (LAP-1)');
    expect((await Product.findById(notebook._id)).variants[0].stock).toBe(10);
    const after = (await call('get', `/${q._id}`)).body.quotation;
    expect(after.status).toBe('confirmada');
    expect(after.items.map((i) => i.stock)).toEqual([10, null]);
  });

  test('se cobra el precio acordado aunque el producto haya cambiado', async () => {
    const q = await confirmed();
    await Product.updateOne({ _id: notebook._id }, { price: 99 });
    expect((await setStatus(q, 'vendida')).body.quotation.total).toBe(3.25);
    // El kárdex guarda el precio acordado, no el de hoy.
    expect((await Movement.find().sort({ _id: 1 }).lean()).map((m) => m.price)).toEqual([1.1, 0.35]);
  });
});

describe('GET /api/quotations', () => {
  beforeEach(async () => {
    const one = await quote([line(pencil, 1)]);
    await quote([line(notebook, 1)], { name: 'José Núñez', phone: '0987654321' });
    await setStatus(one, 'cancelada');
  });
  const list = async (query = {}) => {
    const res = await request(app).get('/api/quotations').query(query).set('Authorization', seller);
    expect(res.status).toBe(200);
    return res.body;
  };

  test('más reciente primero, sin historial', async () => {
    const body = await list();
    expect(body).toMatchObject({ total: 2, page: 1, pages: 1 });
    expect(body.items.map((q) => q.customer.name)).toEqual(['José Núñez', 'María Pérez']);
    expect(body.items[0]).not.toHaveProperty('history');
    expect(body.items[0].items[0]).toMatchObject({ name: 'Cuaderno', label: 'Azul', subtotal: 1.1 });
  });

  test('filtra por estado y por fecha', async () => {
    expect((await list({ status: 'cancelada' })).items.map((q) => q.customer.name)).toEqual(['María Pérez']);
    expect((await list({ to: '2020-01-01' })).total).toBe(0);
    expect((await request(app).get('/api/quotations?from=2026-12-05&to=2026-12-01').set('Authorization', seller)).status).toBe(400);
  });

  test.each([
    ['nunez', 'José Núñez'], // sin tildes
    ['0991234567', 'María Pérez'], // guardado como "099 123-4567"
    ['1234', 'María Pérez'],
    ['maria perez', 'María Pérez'],
  ])('busca "%s" → %s', async (q, name) => {
    expect((await list({ q })).items.map((i) => i.customer.name)).toEqual([name]);
  });

  test('busca por código, completo o en minúsculas', async () => {
    const [last] = (await list()).items;
    expect((await list({ q: last.code.toLowerCase() })).items.map((i) => i.code)).toEqual([last.code]);
  });

  test('detalle inexistente → 404; id inválido → 400', async () => {
    expect((await call('get', '/64b000000000000000000000')).status).toBe(404);
    expect((await call('get', '/abc')).status).toBe(400);
  });
});
