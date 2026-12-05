/**
 * utils/imageStorage.js: detección del tipo real y comportamiento en producción.
 */
const { sniffImage, keyFromUrl } = require('../../src/utils/imageStorage');

describe('sniffImage (tipo real por los primeros bytes)', () => {
  test.each([
    ['PNG', Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(8)]), 'png'],
    ['JPG', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xdb]), Buffer.alloc(8)]), 'jpg'],
    ['WebP', Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')]), 'webp'],
  ])('%s', (_name, buffer, ext) => {
    expect(sniffImage(buffer).ext).toBe(ext);
  });

  test.each([
    ['texto', Buffer.from('hola, esto no es imagen')],
    ['GIF', Buffer.from('GIF89a......')],
    ['SVG (puede llevar scripts)', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')],
    ['vacío', Buffer.alloc(0)],
  ])('rechaza %s', (_name, buffer) => {
    expect(sniffImage(buffer)).toBeNull();
  });
});

describe('keyFromUrl', () => {
  const id = '6af12f37f22363c414b5721f';
  test('reconoce URLs locales, de S3 y de CloudFront', () => {
    expect(keyFromUrl(`/api/uploads/products/${id}/abc-1.png`)).toBe(`products/${id}/abc-1.png`);
    expect(keyFromUrl(`https://b.s3.us-east-1.amazonaws.com/products/${id}/x.jpg`)).toBe(`products/${id}/x.jpg`);
    expect(keyFromUrl(`https://cdn.example.test/products/${id}/x.webp`)).toBe(`products/${id}/x.webp`);
  });

  test('no toca URLs ajenas ni intentos de salir de la carpeta', () => {
    expect(keyFromUrl('https://otro.sitio/foto.png')).toBeNull();
    expect(keyFromUrl('/api/uploads/../../.env')).toBeNull();
    expect(keyFromUrl('')).toBeNull();
  });
});

describe('en producción sin S3_BUCKET_IMAGES', () => {
  test('la subida responde 503 y no escribe en el disco', async () => {
    await jest.isolateModulesAsync(async () => {
      Object.assign(process.env, {
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://127.0.0.1:1/none',
        JWT_SECRET: 'x'.repeat(40),
      });
      try {
        const { saveProductImage, driver } = require('../../src/utils/imageStorage');
        expect(driver()).toBeNull();
        const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(8)]);
        await expect(saveProductImage(id(), png)).rejects.toMatchObject({ status: 503, code: 'STORAGE_NOT_CONFIGURED' });
      } finally {
        process.env.NODE_ENV = 'test';
      }
    });
  });
});

function id() {
  return '6af12f37f22363c414b5721f';
}
