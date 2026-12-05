/**
 * Imagen del producto con S3 (lo que se usa en producción). El cliente de S3
 * se reemplaza por uno falso: las pruebas no necesitan AWS ni red.
 */
process.env.S3_BUCKET_IMAGES = 'jean-fabri-imagenes-test';
process.env.IMAGES_BASE_URL = 'https://cdn.jeanfabri.test/';

const mockSend = jest.fn().mockResolvedValue({});
jest.mock('../../src/config/s3', () => ({ getS3Client: () => ({ send: mockSend }) }));

const request = require('supertest');
const { createApp } = require('../../src/app');
const { Category, Product } = require('../../src/models');
const { useTestDB } = require('../helpers/db');
const { loginAs } = require('../helpers/factories');

useTestDB();

const app = createApp({ loginRateLimit: 1000 });
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 1)]);

let admin;
let product;

beforeEach(async () => {
  mockSend.mockClear();
  admin = (await loginAs('admin')).authHeader;
  const cat = await Category.create({ name: 'Arte' });
  product = await Product.create({ sku: 'TEM-1', name: 'Témperas', categoryId: cat._id, price: 4 });
});

const upload = () =>
  request(app).post(`/api/products/${product._id}/image`).set('Authorization', admin).attach('image', PNG, { filename: 'a.png', contentType: 'image/png' });

test('sube a S3 con la clave products/<id>/<uuid>.png y guarda la URL de CloudFront', async () => {
  const res = await upload();
  expect(res.status).toBe(200);

  expect(mockSend).toHaveBeenCalledTimes(1);
  const { input } = mockSend.mock.calls[0][0];
  expect(input).toMatchObject({
    Bucket: 'jean-fabri-imagenes-test',
    ContentType: 'image/png',
    CacheControl: 'public, max-age=31536000, immutable',
  });
  expect(input.Key).toMatch(new RegExp(`^products/${product._id}/[\\w-]+\\.png$`));
  expect(Buffer.compare(input.Body, PNG)).toBe(0);
  expect(res.body.product.imageUrl).toBe(`https://cdn.jeanfabri.test/${input.Key}`);
});

test('reemplazar la imagen borra la anterior del bucket', async () => {
  const firstKey = (await upload()) && mockSend.mock.calls[0][0].input.Key;
  mockSend.mockClear();
  await upload();
  const names = mockSend.mock.calls.map(([cmd]) => cmd.constructor.name);
  expect(names).toEqual(['PutObjectCommand', 'DeleteObjectCommand']);
  expect(mockSend.mock.calls[1][0].input).toEqual({ Bucket: 'jean-fabri-imagenes-test', Key: firstKey });
});

test('si S3 falla, el producto conserva su imagen anterior y la API responde error', async () => {
  await upload();
  const before = (await Product.findById(product._id)).imageUrl;
  mockSend.mockRejectedValueOnce(new Error('AccessDenied'));
  const res = await upload();
  expect(res.status).toBe(502);
  expect(res.body.error.code).toBe('STORAGE_ERROR');
  expect((await Product.findById(product._id)).imageUrl).toBe(before);
});

test('sin bucket no se monta /api/uploads (las imágenes no salen del disco del servidor)', async () => {
  const res = await request(app).get('/api/uploads/products/x.png');
  expect(res.status).toBe(404);
  expect(res.body.error.code).toBe('ROUTE_NOT_FOUND');
});
