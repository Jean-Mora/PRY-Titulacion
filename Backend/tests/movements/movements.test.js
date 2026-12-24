/**
 * Inventario: POST /api/movements, GET /api/movements, kárdex y alertas.
 * Inventario en modo ESTRICTO (regla original de la arquitectura): la venta se
 * rechaza si no hay stock. El modo por defecto (vender sin stock) se prueba en
 * negative-stock.test.js.
 */
process.env.ALLOW_NEGATIVE_STOCK = 'false';

const request = require('supertest');
const { createApp } = require('../../src/app');
const { Category, Product, Movement } = require('../../src/models');
const stockSocket = require('../../src/sockets/stock');
const { useTestDB } = require('../helpers/db');
const { loginAs } = require('../helpers/factories');

useTestDB();

const app = createApp({ loginRateLimit: 1000 });

let admin;
let seller;
let adminUser;
let category;
let product;
let blue;
let red;

beforeEach(async () => {
  ({ user: adminUser, authHeader: admin } = await loginAs('admin', { name: 'Ana Admin' }));
  seller = (await loginAs('vendedor', { name: 'Víctor Vendedor' })).authHeader;
  category = await Category.create({ name: 'Útiles' });
  product = await Product.create({
    sku: 'CUA-100',
    name: 'Cuaderno',
    categoryId: category._id,
    price: 1.5,
    stockMin: 5,
    variants: [
      { sku: 'CUA-100-AZ', color: 'Azul', stock: 10 },
      { sku: 'CUA-100-RO', color: 'Rojo', stock: 0 },
    ],
  });
  [blue, red] = product.variants;
});

afterEach(() => jest.restoreAllMocks());

const move = (body, auth = admin) => request(app).post('/api/movements').set('Authorization', auth).send(body);
const ids = (variant = blue) => ({ productId: String(product._id), variantId: String(variant._id) });
const stockOf = async (variant = blue) => (await Product.findById(product._id)).variants.id(variant._id).stock;

describe('POST /api/movements — entrada', () => {
  test('suma al stock, guarda stockAfter y el motivo "compra"', async () => {
    const res = await move({ type: 'entrada', quantity: 24, reference: 'Factura 001-045', ...ids(red) });

    expect(res.status).toBe(201);
    expect(res.body.movement).toMatchObject({ type: 'entrada', reason: 'compra', quantity: 24, stockAfter: 24, reference: 'Factura 001-045' });
    expect(String(res.body.movement.userId)).toBe(String(adminUser._id));
    expect(res.body.variant).toMatchObject({ sku: 'CUA-100-RO', label: 'Rojo', stock: 24 });
    expect(res.body.product).toMatchObject({ sku: 'CUA-100', stock: 34, stockMin: 5 });
    expect(await stockOf(red)).toBe(24);
  });
});

describe('POST /api/movements — salida', () => {
  test('resta del stock con motivo "venta"', async () => {
    const res = await move({ type: 'salida', quantity: 3, ...ids() });
    expect(res.status).toBe(201);
    expect(res.body.movement).toMatchObject({ type: 'salida', reason: 'venta', quantity: 3, stockAfter: 7 });
    expect(await stockOf()).toBe(7);
  });

  test('guarda el precio de ese momento; un cambio posterior no lo altera', async () => {
    await move({ type: 'salida', quantity: 2, ...ids() }, seller);
    await Product.updateOne({ _id: product._id }, { price: 9.99 });
    await move({ type: 'salida', quantity: 1, ...ids() }, seller);
    await move({ type: 'entrada', quantity: 5, ...ids() });
    await move({ type: 'ajuste', countedStock: 1, ...ids() });

    const res = await request(app).get(`/api/products/${product._id}/kardex`).set('Authorization', admin);
    expect(res.body.items.map((m) => [m.type, m.price])).toEqual([['salida', 1.5], ['salida', 9.99], ['entrada', null], ['ajuste', null]]);
  });

  test('quien vende no puede enviar su propio precio → 400', async () => {
    expect((await move({ type: 'salida', quantity: 1, price: 0.01, ...ids() }, seller)).status).toBe(400);
  });

  test('sin stock suficiente → 409 INSUFFICIENT_STOCK; no cambia el stock ni registra nada', async () => {
    const res = await move({ type: 'salida', quantity: 11, ...ids() });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INSUFFICIENT_STOCK');
    expect(res.body.error.message).toBe('Stock insuficiente de Cuaderno (Azul): hay 10 y se pidieron 11.');
    expect(await stockOf()).toBe(10);
    expect(await Movement.countDocuments()).toBe(0);
  });

  test('vender exactamente todo el stock deja 0', async () => {
    expect((await move({ type: 'salida', quantity: 10, ...ids() })).body.movement.stockAfter).toBe(0);
    expect((await move({ type: 'salida', quantity: 1, ...ids() })).status).toBe(409);
  });

  test('ventas simultáneas: el stock nunca queda negativo (12 ventas de 1 con 10 en stock)', async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => move({ type: 'salida', quantity: 1, ...ids() })));
    const ok = results.filter((r) => r.status === 201);
    const rejected = results.filter((r) => r.status === 409);

    expect(ok).toHaveLength(10);
    expect(rejected).toHaveLength(2);
    expect(await stockOf()).toBe(0);
    // Cada venta vio un stock distinto: 9, 8, … 0 (ninguna se pisó con otra).
    expect(ok.map((r) => r.body.movement.stockAfter).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(await Movement.countDocuments({ type: 'salida' })).toBe(10);
  });

  test('ventas simultáneas de distintas cantidades: solo pasan las que caben', async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => move({ type: 'salida', quantity: 3, ...ids() })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(3); // 3 × 3 = 9 de 10
    expect(await stockOf()).toBe(1);
    const sum = (await Movement.find({ type: 'salida' })).reduce((s, m) => s + m.quantity, 0);
    expect(10 - sum).toBe(1); // el kárdex cuadra con el stock
  });
});

describe('POST /api/movements — ajuste por conteo', () => {
  test('fija el stock contado y guarda la diferencia con signo', async () => {
    const down = await move({ type: 'ajuste', countedStock: 7, reference: 'Conteo diciembre', ...ids() });
    expect(down.status).toBe(201);
    expect(down.body.movement).toMatchObject({ type: 'ajuste', reason: 'conteo', quantity: -3, stockAfter: 7 });

    const up = await move({ type: 'ajuste', countedStock: 9, ...ids() });
    expect(up.body.movement).toMatchObject({ quantity: 2, stockAfter: 9 });
    expect(await stockOf()).toBe(9);
  });

  test('conteo igual al stock → 400 COUNT_UNCHANGED y no se registra', async () => {
    const res = await move({ type: 'ajuste', countedStock: 10, ...ids() });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('COUNT_UNCHANGED');
    expect(await Movement.countDocuments()).toBe(0);
  });
});

describe('POST /api/movements — permisos y validación', () => {
  test('el vendedor solo registra ventas', async () => {
    expect((await move({ type: 'salida', quantity: 1, ...ids() }, seller)).status).toBe(201);

    const entrada = await move({ type: 'entrada', quantity: 5, ...ids() }, seller);
    const ajuste = await move({ type: 'ajuste', countedStock: 0, ...ids() }, seller);
    expect(entrada.status).toBe(403);
    expect(ajuste.status).toBe(403);
    expect(await stockOf()).toBe(9);
  });

  test('sin sesión → 401', async () => {
    expect((await request(app).post('/api/movements').send({ type: 'salida', quantity: 1, ...ids() })).status).toBe(401);
  });

  test.each([
    ['cantidad 0', { type: 'salida', quantity: 0 }],
    ['cantidad negativa', { type: 'entrada', quantity: -2 }],
    ['cantidad decimal', { type: 'entrada', quantity: 1.5 }],
    ['sin cantidad', { type: 'salida' }],
    ['conteo en una salida', { type: 'salida', quantity: 1, countedStock: 3 }],
    ['ajuste sin conteo', { type: 'ajuste' }],
    ['conteo negativo', { type: 'ajuste', countedStock: -1 }],
    ['motivo enviado por el cliente', { type: 'salida', quantity: 1, reason: 'cotizacion' }],
    ['tipo desconocido', { type: 'robo', quantity: 1 }],
  ])('%s → 400', async (_name, body) => {
    const res = await move({ ...body, ...ids() });
    expect(res.status).toBe(400);
    expect(await Movement.countDocuments()).toBe(0);
  });

  test('producto inexistente o variante de otro producto → 404', async () => {
    const other = await Product.create({ sku: 'X-1', name: 'Otro', categoryId: category._id, price: 1 });
    const noProduct = await move({ type: 'entrada', quantity: 1, productId: '64b000000000000000000000', variantId: String(blue._id) });
    const foreign = await move({ type: 'entrada', quantity: 1, productId: String(product._id), variantId: String(other.variants[0]._id) });
    expect(noProduct.status).toBe(404);
    expect(noProduct.body.error.code).toBe('PRODUCT_NOT_FOUND');
    expect(foreign.status).toBe(404);
    expect(foreign.body.error.code).toBe('VARIANT_NOT_FOUND');
  });

  test('si el movimiento no se puede guardar, el stock vuelve a como estaba', async () => {
    jest.spyOn(Movement.prototype, 'save').mockRejectedValueOnce(new Error('se cayó la conexión'));
    const res = await move({ type: 'salida', quantity: 4, ...ids() });
    expect(res.status).toBe(500);
    expect(await stockOf()).toBe(10);
    expect(await Movement.countDocuments()).toBe(0);
  });

  test('un producto con movimientos ya no se puede eliminar', async () => {
    await move({ type: 'salida', quantity: 10, ...ids() });
    const res = await request(app).delete(`/api/products/${product._id}`).set('Authorization', admin);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PRODUCT_HAS_MOVEMENTS');
  });
});

describe('eventos de stock', () => {
  test('stock:updated en cada movimiento, con el stock de la variante y el total', async () => {
    const updated = jest.spyOn(stockSocket, 'emitStockUpdated');
    await move({ type: 'entrada', quantity: 2, ...ids(red) });
    const payload = {
      productId: String(product._id), variantId: String(red._id), stock: 2, productStock: 12, lastUnits: true, productLastUnits: false,
    };
    expect(updated).toHaveBeenCalledWith({ staff: payload, visitors: payload });
  });

  test('stock:low solo cuando la variante CRUZA hacia su mínimo (no en cada venta)', async () => {
    const low = jest.spyOn(stockSocket, 'emitStockLow');

    await move({ type: 'salida', quantity: 4, ...ids() }); // 10 → 6: sobre el mínimo
    expect(low).not.toHaveBeenCalled();

    await move({ type: 'salida', quantity: 1, ...ids() }); // 6 → 5: llega al mínimo
    expect(low).toHaveBeenCalledTimes(1);
    expect(low).toHaveBeenCalledWith({
      productId: String(product._id), variantId: String(blue._id), sku: 'CUA-100-AZ', name: 'Cuaderno', label: 'Azul', stock: 5, stockMin: 5,
    });

    await move({ type: 'salida', quantity: 1, ...ids() }); // 5 → 4: ya estaba bajo, no repite
    expect(low).toHaveBeenCalledTimes(1);

    await move({ type: 'entrada', quantity: 10, ...ids() }); // 4 → 14: repuesto
    await move({ type: 'ajuste', countedStock: 2, ...ids() }); // 14 → 2: vuelve a cruzar
    expect(low).toHaveBeenCalledTimes(2);
  });

  test('sin stock mínimo configurado no hay alertas', async () => {
    await Product.updateOne({ _id: product._id }, { stockMin: 0 });
    const low = jest.spyOn(stockSocket, 'emitStockLow');
    await move({ type: 'salida', quantity: 10, ...ids() });
    expect(low).not.toHaveBeenCalled();
  });
});

describe('GET /api/movements/settings', () => {
  test('informa al frontend que el stock negativo NO está permitido', async () => {
    const res = await request(app).get('/api/movements/settings').set('Authorization', seller);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ allowNegativeStock: false });
  });
});

describe('GET /api/movements', () => {
  const at = (iso) => new Date(iso);

  beforeEach(async () => {
    const base = { productId: product._id, variantId: blue._id, userId: adminUser._id, reference: '' };
    // Fechas fijas en hora de Ecuador (UTC-5).
    await Movement.collection.insertMany([
      { ...base, type: 'entrada', reason: 'compra', quantity: 10, stockAfter: 10, createdAt: at('2026-12-01T09:00:00-05:00') },
      { ...base, type: 'salida', reason: 'venta', quantity: 2, stockAfter: 8, createdAt: at('2026-12-02T23:30:00-05:00') },
      { ...base, type: 'salida', reason: 'venta', quantity: 1, stockAfter: 7, createdAt: at('2026-12-03T00:10:00-05:00') },
      { ...base, variantId: red._id, type: 'ajuste', reason: 'conteo', quantity: 3, stockAfter: 3, createdAt: at('2026-12-04T10:00:00-05:00') },
    ]);
  });

  const list = (qs = '', auth = admin) => request(app).get(`/api/movements${qs}`).set('Authorization', auth);

  test('más reciente primero, con producto, variante y usuario', async () => {
    const res = await list();
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 4, page: 1, pages: 1 });
    expect(res.body.items.map((m) => [m.type, m.quantity])).toEqual([['ajuste', 3], ['salida', 1], ['salida', 2], ['entrada', 10]]);
    expect(res.body.items[0]).toMatchObject({
      reason: 'conteo',
      stockAfter: 3,
      product: { name: 'Cuaderno', sku: 'CUA-100' },
      variant: { sku: 'CUA-100-RO', label: 'Rojo' },
      user: { name: 'Ana Admin' },
    });
  });

  test('filtra por tipo y por producto', async () => {
    expect((await list('?type=salida')).body.total).toBe(2);
    const other = await Product.create({ sku: 'X-1', name: 'Otro', categoryId: category._id, price: 1 });
    expect((await list(`?productId=${other._id}`)).body.total).toBe(0);
    expect((await list(`?productId=${product._id}`)).body.total).toBe(4);
  });

  test('filtra por fecha en hora de Ecuador: "hasta" incluye todo ese día', async () => {
    const day2 = await list('?from=2026-12-02&to=2026-12-02');
    expect(day2.body.items.map((m) => m.quantity)).toEqual([2]); // 23:30 del 2 entra; 00:10 del 3 no
    expect((await list('?from=2026-12-03')).body.total).toBe(2);
    expect((await list('?to=2026-12-01')).body.total).toBe(1);
  });

  test('fechas inválidas o "desde" después de "hasta" → 400', async () => {
    expect((await list('?from=ayer')).status).toBe(400);
    expect((await list('?from=2026-12-05&to=2026-12-01')).status).toBe(400);
  });

  test('pagina', async () => {
    const res = await list('?limit=3&page=2');
    expect(res.body).toMatchObject({ total: 4, pages: 2, page: 2 });
    expect(res.body.items).toHaveLength(1);
  });

  test('solo admin', async () => {
    expect((await list('', seller)).status).toBe(403);
  });
});

describe('GET /api/products/:id/kardex', () => {
  beforeEach(async () => {
    await move({ type: 'salida', quantity: 2, reference: 'Venta 1', ...ids() }, seller);
    await move({ type: 'entrada', quantity: 5, ...ids(red) });
    await move({ type: 'ajuste', countedStock: 7, ...ids() });
  });

  const kardex = (qs = '', auth = seller, id = product._id) => request(app).get(`/api/products/${id}/kardex${qs}`).set('Authorization', auth);

  test('historial cronológico del producto, con el resumen de variantes (vendedor puede verlo)', async () => {
    const res = await kardex();
    expect(res.status).toBe(200);
    expect(res.body.product).toMatchObject({ sku: 'CUA-100', stockMin: 5, stock: 12 });
    expect(res.body.product.variants.map((v) => [v.label, v.stock])).toEqual([['Azul', 7], ['Rojo', 5]]);
    expect(res.body.items.map((m) => [m.variant.label, m.type, m.quantity, m.stockAfter])).toEqual([
      ['Azul', 'salida', 2, 8],
      ['Rojo', 'entrada', 5, 5],
      ['Azul', 'ajuste', -1, 7],
    ]);
    expect(res.body.items[0]).toMatchObject({ reference: 'Venta 1', user: { name: 'Víctor Vendedor' } });
    expect(res.body).toMatchObject({ total: 3, limit: 50 });
  });

  test('filtra por variante', async () => {
    const res = await kardex(`?variantId=${red._id}`);
    expect(res.body.items.map((m) => m.type)).toEqual(['entrada']);
  });

  test('el stock de cada fila coincide con sumar los movimientos', async () => {
    const res = await kardex(`?variantId=${blue._id}`);
    let stock = 10; // stock inicial de la variante azul
    for (const m of res.body.items) {
      stock = m.type === 'salida' ? stock - m.quantity : stock + m.quantity;
      expect(m.stockAfter).toBe(stock);
    }
  });

  test('producto inexistente o variante ajena → 404', async () => {
    expect((await kardex('', seller, '64b000000000000000000000')).status).toBe(404);
    expect((await kardex('?variantId=64b000000000000000000000')).status).toBe(404);
  });

  test('sin sesión → 401', async () => {
    expect((await request(app).get(`/api/products/${product._id}/kardex`)).status).toBe(401);
  });
});

describe('GET /api/products/alerts', () => {
  test('variantes activas en o bajo su mínimo, las de menor stock primero', async () => {
    await Product.create([
      { sku: 'LAP-1', name: 'Lápiz', categoryId: category._id, price: 0.3, stockMin: 10, variants: [{ sku: 'LAP-1', stock: 10 }] },
      { sku: 'GOM-1', name: 'Goma', categoryId: category._id, price: 0.2, stockMin: 3, variants: [{ sku: 'GOM-1', stock: 4 }] },
      { sku: 'OFF-1', name: 'Inactivo', categoryId: category._id, price: 1, stockMin: 5, active: false, variants: [{ sku: 'OFF-1', stock: 0 }] },
      { sku: 'NOM-1', name: 'Sin mínimo', categoryId: category._id, price: 1, stockMin: 0, variants: [{ sku: 'NOM-1', stock: 0 }] },
    ]);

    const res = await request(app).get('/api/products/alerts').set('Authorization', seller);

    expect(res.status).toBe(200);
    expect(res.body.items.map((a) => [a.sku, a.name, a.label, a.stock, a.stockMin])).toEqual([
      ['CUA-100-RO', 'Cuaderno', 'Rojo', 0, 5],
      ['LAP-1', 'Lápiz', 'Única', 10, 10],
    ]);
  });

  test('sin sesión → 401', async () => {
    expect((await request(app).get('/api/products/alerts')).status).toBe(401);
  });
});
