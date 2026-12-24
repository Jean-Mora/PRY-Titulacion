/**
 * Inventario en el modo POR DEFECTO (ALLOW_NEGATIVE_STOCK sin definir = true):
 * se puede vender aunque no haya stock registrado y el stock queda negativo.
 * El modo estricto se prueba en movements.test.js.
 */
const request = require('supertest');
const env = require('../../src/config/env');
const { createApp } = require('../../src/app');
const { Category, Product, Movement } = require('../../src/models');
const stockSocket = require('../../src/sockets/stock');
const { useTestDB } = require('../helpers/db');
const { loginAs } = require('../helpers/factories');

useTestDB();

const app = createApp({ loginRateLimit: 1000 });

let admin;
let seller;
let category;
let product;
let variant;

beforeEach(async () => {
  admin = (await loginAs('admin')).authHeader;
  seller = (await loginAs('vendedor')).authHeader;
  category = await Category.create({ name: 'Útiles' });
  product = await Product.create({
    sku: 'LAP-1', name: 'Lápiz', categoryId: category._id, price: 0.3, stockMin: 2,
    variants: [{ sku: 'LAP-1', stock: 3 }],
  });
  [variant] = product.variants;
});

afterEach(() => jest.restoreAllMocks());

const ids = () => ({ productId: String(product._id), variantId: String(variant._id) });
const sell = (quantity, auth = seller) =>
  request(app).post('/api/movements').set('Authorization', auth).send({ type: 'salida', quantity, ...ids() });
const stock = async () => (await Product.findById(product._id)).variants[0].stock;

test('el modo por defecto permite stock negativo', () => {
  expect(env.ALLOW_NEGATIVE_STOCK).toBe(true);
});

test('GET /api/movements/settings lo informa al frontend', async () => {
  const res = await request(app).get('/api/movements/settings').set('Authorization', seller);
  expect(res.body).toEqual({ allowNegativeStock: true });
});

test('vender más de lo que hay se registra y el stock queda negativo', async () => {
  const res = await sell(5);
  expect(res.status).toBe(201);
  expect(res.body.movement).toMatchObject({ type: 'salida', reason: 'venta', quantity: 5, stockAfter: -2 });
  expect(res.body.variant.stock).toBe(-2);
  expect(res.body.product.stock).toBe(-2);
  expect(await stock()).toBe(-2);
});

test('ventas simultáneas: todas pasan y ninguna se pisa (cada una ve un stock distinto)', async () => {
  const results = await Promise.all(Array.from({ length: 6 }, () => sell(1)));
  expect(results.every((r) => r.status === 201)).toBe(true);
  expect(await stock()).toBe(-3);
  expect(results.map((r) => r.body.movement.stockAfter).sort((a, b) => a - b)).toEqual([-3, -2, -1, 0, 1, 2]);
  expect(await Movement.countDocuments()).toBe(6);
});

test('el evento público nunca muestra el faltante; el del panel sí', async () => {
  const updated = jest.spyOn(stockSocket, 'emitStockUpdated');
  await sell(5);
  const { staff, visitors } = updated.mock.calls[0][0];
  expect(staff).toMatchObject({ stock: -2, productStock: -2 });
  expect(visitors).toMatchObject({ stock: 0, productStock: 0, lastUnits: false, productLastUnits: false });
});

test('una entrada posterior repone desde el negativo', async () => {
  await sell(5);
  const res = await request(app).post('/api/movements').set('Authorization', admin).send({ type: 'entrada', quantity: 10, ...ids() });
  expect(res.body.movement.stockAfter).toBe(8);
});

test('el ajuste por conteo corrige un stock negativo', async () => {
  await sell(5); // -2
  const res = await request(app).post('/api/movements').set('Authorization', admin).send({ type: 'ajuste', countedStock: 0, ...ids() });
  expect(res.body.movement).toMatchObject({ quantity: 2, stockAfter: 0 });
});

test('alerta: avisa al cruzar el mínimo y la variante negativa aparece primero en /alerts', async () => {
  const low = jest.spyOn(stockSocket, 'emitStockLow');
  await sell(5); // 3 → -2 cruza el mínimo 2
  expect(low).toHaveBeenCalledTimes(1);
  expect(low.mock.calls[0][0]).toMatchObject({ stock: -2, stockMin: 2 });

  const res = await request(app).get('/api/products/alerts').set('Authorization', seller);
  expect(res.body.items.map((a) => [a.sku, a.stock])).toEqual([['LAP-1', -2]]);
});

test('una variante en negativo no se puede quitar del producto', async () => {
  const withTwo = await Product.create({
    sku: 'CUA-1', name: 'Cuaderno', categoryId: category._id, price: 1,
    variants: [{ sku: 'CUA-1-AZ', color: 'Azul', stock: 0 }, { sku: 'CUA-1-RO', color: 'Rojo', stock: -1 }],
  });
  const [blue] = withTwo.variants;
  const res = await request(app)
    .patch(`/api/products/${withTwo._id}`)
    .set('Authorization', admin)
    .send({ variants: [{ _id: String(blue._id), sku: 'CUA-1-AZ' }] });
  expect(res.status).toBe(409);
  expect(res.body.error.code).toBe('VARIANT_HAS_STOCK');
  expect(res.body.error.message).toContain('CUA-1-RO (-1 u.)');
});

test('un producto con variantes que se compensan (+2 y −2) no se puede eliminar', async () => {
  const p = await Product.create({
    sku: 'X-1', name: 'Mixto', categoryId: category._id, price: 1,
    variants: [{ sku: 'X-1-A', color: 'A', stock: 2 }, { sku: 'X-1-B', color: 'B', stock: -2 }],
  });
  expect(p.stock).toBe(0);
  const res = await request(app).delete(`/api/products/${p._id}`).set('Authorization', admin);
  expect(res.status).toBe(409);
  expect(res.body.error.code).toBe('PRODUCT_HAS_STOCK');
});

test('editar un producto con stock negativo no falla (el modelo lo acepta)', async () => {
  await sell(5);
  const res = await request(app).patch(`/api/products/${product._id}`).set('Authorization', admin).send({ price: 0.35 });
  expect(res.status).toBe(200);
  expect(res.body.product.stock).toBe(-2);
});
