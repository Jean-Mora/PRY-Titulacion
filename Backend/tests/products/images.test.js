/**
 * Imagen del producto con almacenamiento LOCAL (sin S3): lo que se usa en
 * desarrollo. tests/helpers/env.js apunta UPLOADS_DIR a una carpeta temporal.
 */
const fs = require('node:fs');
const path = require('node:path');
const request = require('supertest');
const env = require('../../src/config/env');
const { createApp } = require('../../src/app');
const { Category, Product } = require('../../src/models');
const { useTestDB } = require('../helpers/db');
const { loginAs } = require('../helpers/factories');

useTestDB();

const app = createApp({ loginRateLimit: 1000 });

/** Cabeceras mínimas de cada formato (el servidor comprueba los primeros bytes). */
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 1)]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 2)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(32, 3)]);

let admin;
let product;

beforeEach(async () => {
  admin = (await loginAs('admin')).authHeader;
  const cat = await Category.create({ name: 'Arte' });
  product = await Product.create({ sku: 'TEM-1', name: 'Témperas', categoryId: cat._id, price: 4 });
});

afterAll(() => fs.rmSync(env.UPLOADS_DIR, { recursive: true, force: true }));

const send = (buffer, { filename = 'foto.png', contentType = 'image/png', id = product._id, auth = admin } = {}) => {
  const req = request(app).post(`/api/products/${id}/image`);
  if (auth) req.set('Authorization', auth);
  return req.attach('image', buffer, { filename, contentType });
};
const fileOf = (url) => path.join(env.UPLOADS_DIR, url.replace('/api/uploads/', ''));

describe('POST /api/products/:id/image', () => {
  test('guarda la imagen, actualiza imageUrl y la sirve en /api/uploads', async () => {
    const res = await send(PNG);
    expect(res.status).toBe(200);
    const url = res.body.product.imageUrl;
    expect(url).toMatch(new RegExp(`^/api/uploads/products/${product._id}/[\\w-]+\\.png$`));
    expect((await Product.findById(product._id)).imageUrl).toBe(url);

    const served = await request(app).get(url).buffer(true).parse((r, cb) => {
      const chunks = [];
      r.on('data', (c) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toBe('image/png');
    expect(Buffer.compare(served.body, PNG)).toBe(0);
  });

  test('acepta JPG y WebP y usa la extensión real', async () => {
    expect((await send(JPG, { filename: 'a.jpg', contentType: 'image/jpeg' })).body.product.imageUrl).toMatch(/\.jpg$/);
    expect((await send(WEBP, { filename: 'a.webp', contentType: 'image/webp' })).body.product.imageUrl).toMatch(/\.webp$/);
  });

  test('al reemplazar la imagen borra la anterior', async () => {
    const first = (await send(PNG)).body.product.imageUrl;
    expect(fs.existsSync(fileOf(first))).toBe(true);
    const second = (await send(JPG, { filename: 'b.jpg', contentType: 'image/jpeg' })).body.product.imageUrl;
    expect(second).not.toBe(first);
    expect(fs.existsSync(fileOf(first))).toBe(false);
    expect(fs.existsSync(fileOf(second))).toBe(true);
  });

  test('un archivo que dice ser PNG pero no lo es → 400 (se revisan los bytes)', async () => {
    const res = await send(Buffer.from('esto no es una imagen, es texto plano'), { filename: 'falsa.png' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_FILE_TYPE');
    expect((await Product.findById(product._id)).imageUrl).toBe('');
  });

  test('tipo no permitido (GIF) → 400; más de 5 MB → 400; sin archivo → 400', async () => {
    expect((await send(Buffer.from('GIF89a........'), { filename: 'a.gif', contentType: 'image/gif' })).status).toBe(400);

    const big = await send(Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]));
    expect(big.status).toBe(400);
    expect(big.body.error.code).toBe('LIMIT_FILE_SIZE');

    const none = await request(app).post(`/api/products/${product._id}/image`).set('Authorization', admin);
    expect(none.status).toBe(400);
    expect(none.body.error.code).toBe('FILE_REQUIRED');
  });

  test('producto inexistente → 404 sin dejar archivos huérfanos; id inválido → 400', async () => {
    const res = await send(PNG, { id: '64b000000000000000000000' });
    expect(res.status).toBe(404);
    expect(fs.existsSync(path.join(env.UPLOADS_DIR, 'products', '64b000000000000000000000'))).toBe(false);
    expect((await send(PNG, { id: 'abc' })).status).toBe(400);
  });

  test('solo admin', async () => {
    const { authHeader } = await loginAs('vendedor');
    expect((await send(PNG, { auth: authHeader })).status).toBe(403);
    expect((await send(PNG, { auth: null })).status).toBe(401);
  });

  test('PATCH del producto no permite escribir imageUrl a mano', async () => {
    const res = await request(app).patch(`/api/products/${product._id}`).set('Authorization', admin).send({ imageUrl: 'https://otro.sitio/x.png' });
    expect(res.status).toBe(400);
  });
});

describe('DELETE /api/products/:id/image', () => {
  test('quita la imagen y borra el archivo', async () => {
    const url = (await send(PNG)).body.product.imageUrl;
    const res = await request(app).delete(`/api/products/${product._id}/image`).set('Authorization', admin);
    expect(res.status).toBe(200);
    expect(res.body.product.imageUrl).toBe('');
    expect(fs.existsSync(fileOf(url))).toBe(false);
  });

  test('sin imagen no falla', async () => {
    const res = await request(app).delete(`/api/products/${product._id}/image`).set('Authorization', admin);
    expect(res.status).toBe(200);
  });

  test('al eliminar el producto también se borra su imagen', async () => {
    const url = (await send(PNG)).body.product.imageUrl;
    expect((await request(app).delete(`/api/products/${product._id}`).set('Authorization', admin)).status).toBe(204);
    expect(fs.existsSync(fileOf(url))).toBe(false);
  });
});
