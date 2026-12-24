/**
 * Socket.io de inventario con un cliente real: quién recibe cada evento.
 */
// Modo estricto: este archivo prueba la venta rechazada por falta de stock.
process.env.ALLOW_NEGATIVE_STOCK = 'false';

const http = require('node:http');
const { Server } = require('socket.io');
const { io: connect } = require('socket.io-client');
const request = require('supertest');
const { createApp } = require('../../src/app');
const { initStockSocket, emitStockUpdated } = require('../../src/sockets/stock');
const { signToken } = require('../../src/utils/jwt');
const { Category, Product } = require('../../src/models');
const { useTestDB } = require('../helpers/db');
const { createUser, loginAs } = require('../helpers/factories');

useTestDB();

let server;
let url;
const clients = [];

beforeAll(async () => {
  server = http.createServer(createApp({ loginRateLimit: 1000 }));
  initStockSocket(new Server(server));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${server.address().port}`;
});

afterEach(() => {
  while (clients.length) clients.pop().close();
});

afterAll(() => new Promise((resolve) => server.close(resolve)));

/** Conecta un cliente y espera a que la conexión esté lista (ya dentro de su sala). */
function client(token) {
  const socket = connect(url, { auth: token ? { token } : {}, transports: ['websocket'], reconnection: false });
  clients.push(socket);
  const events = [];
  socket.onAny((name, payload) => events.push({ name, payload }));
  return new Promise((resolve, reject) => {
    socket.on('connect', () => resolve({ socket, events }));
    socket.on('connect_error', reject);
  });
}

const until = async (check, ms = 2000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('El evento no llegó a tiempo');
};

let admin;
let product;
let variant;

beforeEach(async () => {
  const { user, authHeader } = await loginAs('admin');
  admin = { user, authHeader, token: authHeader.replace('Bearer ', '') };
  const cat = await Category.create({ name: 'Útiles' });
  product = await Product.create({
    sku: 'LAP-1', name: 'Lápiz', categoryId: cat._id, price: 0.3, stockMin: 3,
    variants: [{ sku: 'LAP-1', stock: 4 }],
  });
  [variant] = product.variants;
});

const sell = (quantity) =>
  request(server).post('/api/movements').set('Authorization', admin.authHeader)
    .send({ type: 'salida', quantity, productId: String(product._id), variantId: String(variant._id) });

test('el panel (con token) recibe stock:updated y stock:low; el catálogo (sin token) solo stock:updated', async () => {
  const staff = await client(admin.token);
  const visitor = await client();

  expect((await sell(1)).status).toBe(201); // 4 → 3: llega al mínimo
  await until(() => staff.events.some((e) => e.name === 'stock:low') && visitor.events.length > 0);
  await new Promise((r) => setTimeout(r, 100)); // margen por si llegara un stock:low al visitante

  const expectedUpdate = { productId: String(product._id), variantId: String(variant._id), stock: 3, productStock: 3, lastUnits: true, productLastUnits: true };
  expect(staff.events).toEqual([
    { name: 'stock:updated', payload: expectedUpdate },
    { name: 'stock:low', payload: { productId: String(product._id), variantId: String(variant._id), sku: 'LAP-1', name: 'Lápiz', label: 'Única', stock: 3, stockMin: 3 } },
  ]);
  expect(visitor.events).toEqual([{ name: 'stock:updated', payload: expectedUpdate }]);
});

test('un token inválido o de un usuario desactivado conecta como visitante (sin stock:low)', async () => {
  const inactive = await createUser({ role: 'vendedor', active: false });
  const fake = await client('token-falso');
  const disabled = await client(signToken(inactive));

  await sell(1);
  await until(() => fake.events.length > 0 && disabled.events.length > 0);
  await new Promise((r) => setTimeout(r, 100));

  for (const c of [fake, disabled]) expect(c.events.map((e) => e.name)).toEqual(['stock:updated']);
});

test('una venta rechazada por falta de stock no emite eventos', async () => {
  const staff = await client(admin.token);
  expect((await sell(99)).status).toBe(409);
  await new Promise((r) => setTimeout(r, 150));
  expect(staff.events).toEqual([]);
});

test('con stock negativo el visitante ve 0 y el panel ve el faltante real', async () => {
  const staff = await client(admin.token);
  const visitor = await client();

  // Este archivo corre en modo estricto: el evento se emite directamente.
  const ids = { productId: String(product._id), variantId: String(variant._id) };
  emitStockUpdated({ staff: { ...ids, stock: -2 }, visitors: { ...ids, stock: 0 } });
  await until(() => staff.events.length > 0 && visitor.events.length > 0);
  await new Promise((r) => setTimeout(r, 100));

  expect(staff.events.map((e) => e.payload.stock)).toEqual([-2]);
  expect(visitor.events.map((e) => e.payload.stock)).toEqual([0]);
});
