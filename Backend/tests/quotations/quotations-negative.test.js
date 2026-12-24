/**
 * Vender una cotización en el modo POR DEFECTO: se permite aunque no alcance
 * el stock (ALLOW_NEGATIVE_STOCK sin definir = true).
 */
const request = require('supertest');
const { createApp } = require('../../src/app');
const { Category, Product, Movement } = require('../../src/models');
const { useTestDB } = require('../helpers/db');
const { loginAs } = require('../helpers/factories');

useTestDB();

const app = createApp({ loginRateLimit: 1000 });

test('una cotización sin stock suficiente se vende y el stock queda negativo', async () => {
  const { authHeader } = await loginAs('vendedor');
  const cat = await Category.create({ name: 'Útiles' });
  const p = await Product.create({ sku: 'LAP-1', name: 'Lápiz', categoryId: cat._id, price: 0.35, variants: [{ sku: 'LAP-1', stock: 1 }] });
  const api = (method, path, body) => request(app)[method](`/api/quotations${path}`).set('Authorization', authHeader).send(body);

  const { quotation } = (await api('post', '', {
    customer: { name: 'María', phone: '0991234567' },
    items: [{ productId: String(p._id), variantId: String(p.variants[0]._id), quantity: 4 }],
  })).body;
  expect(quotation.code).toBe('COT-000001');
  await api('patch', `/${quotation._id}/status`, { status: 'confirmada' });
  const sold = await api('patch', `/${quotation._id}/status`, { status: 'vendida' });

  expect(sold.status).toBe(200);
  expect(sold.body.quotation.items[0].stock).toBe(-3);
  expect(await Movement.findOne().lean()).toMatchObject({ reason: 'cotizacion', quantity: 4, stockAfter: -3, reference: 'COT-000001' });
});
