/**
 * POST /api/products/import — importación CSV con vista previa.
 */
const request = require('supertest');
const { createApp } = require('../../src/app');
const { Category, Product } = require('../../src/models');
const { MAX_ROWS } = require('../../src/modules/products/products.import');
const { useTestDB } = require('../helpers/db');
const { loginAs } = require('../helpers/factories');

useTestDB();

const app = createApp({ loginRateLimit: 1000 });
let admin;

beforeEach(async () => {
  admin = (await loginAs('admin')).authHeader;
  await Category.create([{ name: 'Útiles escolares' }, { name: 'Arte' }]);
});

const HEADER = 'sku;nombre;categoria;precio;costo;stock_minimo;descripcion;etiquetas;activo;variante_sku;color;tamano;modelo';
const csv = (...lines) => Buffer.from([HEADER, ...lines].join('\n'), 'utf8');

const upload = (buffer, { dryRun = false, filename = 'productos.csv', auth = admin, contentType = 'text/csv' } = {}) => {
  const req = request(app).post(`/api/products/import${dryRun ? '?dryRun=true' : ''}`);
  if (auth) req.set('Authorization', auth);
  return req.attach('file', buffer, { filename, contentType });
};

const GOOD = csv(
  'LAP-HB;Lápiz HB;útiles escolares;0,35;0,10;10;Grafito;nuevo;si;;;;',
  'CUA-100;Cuaderno 100 hojas;Utiles Escolares;1,50;0,90;5;;oferta;;CUA-100-AZ;Azul;A4;',
  'CUA-100;Cuaderno 100 hojas;Utiles Escolares;1,50;0,90;5;;oferta;;CUA-100-RO;Rojo;A4;',
  'TEM-6;Témperas x6;arte;$ 4.00;;;;;no;;;;',
);

describe('vista previa (dryRun)', () => {
  test('valida todo, agrupa variantes por SKU y no guarda nada', async () => {
    const res = await upload(GOOD, { dryRun: true });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ dryRun: true, delimiter: ';', rows: 4, created: 0, errors: [] });
    expect(res.body.valid.map((v) => [v.line, v.sku, v.category, v.price, v.variants])).toEqual([
      [2, 'LAP-HB', 'Útiles escolares', 0.35, 1],
      [3, 'CUA-100', 'Útiles escolares', 1.5, 2],
      [5, 'TEM-6', 'Arte', 4, 1],
    ]);
    expect(await Product.countDocuments()).toBe(0);
  });
});

describe('importar', () => {
  test('crea los productos con sus variantes; el stock empieza en 0', async () => {
    const res = await upload(GOOD);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ dryRun: false, created: 3, errors: [] });

    const cuaderno = await Product.findOne({ sku: 'CUA-100' }).populate('category');
    expect(cuaderno).toMatchObject({ name: 'Cuaderno 100 hojas', price: 1.5, cost: 0.9, stockMin: 5, tags: ['oferta'], active: true });
    expect(cuaderno.category.name).toBe('Útiles escolares');
    expect(cuaderno.variants.map((v) => [v.sku, v.color, v.size, v.stock])).toEqual([
      ['CUA-100-AZ', 'Azul', 'A4', 0],
      ['CUA-100-RO', 'Rojo', 'A4', 0],
    ]);

    const lapiz = await Product.findOne({ sku: 'LAP-HB' });
    expect(lapiz.variants.map((v) => v.label)).toEqual(['Única']);
    expect(lapiz.tags).toEqual(['nuevo']);
    expect((await Product.findOne({ sku: 'TEM-6' })).active).toBe(false);
  });

  test('crea los válidos y reporta cada error con su línea y columna', async () => {
    await Product.create({ sku: 'EXISTE-1', name: 'Ya cargado', categoryId: (await Category.findOne())._id, price: 1 });

    const res = await upload(
      csv(
        'OK-1;Borrador;arte;0.25;;;;;;;;;', // 2 válido
        'P-2;Sin precio;arte;;;;;;;;;;', // 3
        'P-3;Categoría mala;Juguetes;1;;;;;;;;;', // 4
        'P-4;Etiqueta mala;arte;1;;;;liquidacion;;;;;', // 5
        ';Sin SKU;arte;1;;;;;;;;;', // 6
        'EXISTE-1;Repetido en la base;arte;1;;;;;;;;;', // 7
        'DUP-1;Primero;arte;1;;;;;;DUP-V;;;', // 8 válido
        'DUP-2;Segundo;arte;1;;;;;;DUP-V;;;', // 9 variante repetida en otro producto
        'P-5;Precio raro;arte;1.234;;;;;quizas;;;;', // 10
      ),
    );

    expect(res.status).toBe(201);
    expect(res.body.created).toBe(2);
    expect(res.body.valid.map((v) => v.sku)).toEqual(['OK-1', 'DUP-1']);
    const byLine = Object.fromEntries(res.body.errors.map((e) => [`${e.line}:${e.column}`, e.message]));
    expect(byLine['3:precio']).toBe('Falta el precio.');
    expect(byLine['4:categoria']).toMatch(/"Juguetes" no existe/);
    expect(byLine['5:etiquetas']).toMatch(/liquidacion/);
    expect(byLine['6:sku']).toBe('Falta el SKU.');
    expect(byLine['7:sku']).toMatch(/ya existe/);
    expect(byLine['9:sku']).toMatch(/DUP-V ya aparece en la línea 8/);
    expect(byLine['10:precio']).toMatch(/2 decimales/);
    expect(byLine['10:activo']).toMatch(/si.*no/);
    expect(res.body.errors.map((e) => e.line)).toEqual([...res.body.errors.map((e) => e.line)].sort((a, b) => a - b));

    expect((await Product.find().sort({ sku: 1 })).map((p) => p.sku)).toEqual(['DUP-1', 'EXISTE-1', 'OK-1']);
  });

  test('filas repetidas de un SKU sin datos de variante → error en la fila', async () => {
    const res = await upload(csv('X-1;Regla;arte;1;;;;;;;;;', 'X-1;Regla;arte;1;;;;;;;;;'), { dryRun: true });
    expect(res.body.valid).toHaveLength(0);
    expect(res.body.errors[0]).toMatchObject({ column: 'variante_sku', sku: 'X-1' });
  });

  test('acepta coma como separador, cabeceras con tildes/mayúsculas y avisa columnas desconocidas', async () => {
    const file = Buffer.from('SKU,Nombre,Categoría,Precio,Stock\nG-1,Goma,Arte,0.5,30\n', 'utf8');
    const res = await upload(file);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ delimiter: ',', created: 1, ignoredColumns: ['Stock'] });
    expect((await Product.findOne({ sku: 'G-1' })).stock).toBe(0);
  });
});

describe('errores del archivo', () => {
  test('faltan columnas obligatorias → 400 con la lista', async () => {
    const res = await upload(Buffer.from('sku;nombre\nA;B\n'));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('CSV_MISSING_COLUMNS');
    expect(res.body.error.message).toMatch(/categoria, precio/);
  });

  test('vacío o solo cabecera → 400', async () => {
    expect((await upload(Buffer.from(''))).body.error.code).toBe('CSV_EMPTY');
    expect((await upload(csv())).body.error.code).toBe('CSV_EMPTY');
  });

  test(`más de ${MAX_ROWS} filas → 400`, async () => {
    const lines = Array.from({ length: MAX_ROWS + 1 }, (_, i) => `S-${i};P;arte;1;;;;;;;;;`);
    const res = await upload(csv(...lines));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('CSV_TOO_MANY_ROWS');
  });

  test('sin archivo → 400; archivo que no es CSV → 400', async () => {
    const noFile = await request(app).post('/api/products/import').set('Authorization', admin);
    expect(noFile.status).toBe(400);
    expect(noFile.body.error.code).toBe('FILE_REQUIRED');

    const pdf = await upload(Buffer.from('%PDF-1.4'), { filename: 'lista.pdf', contentType: 'application/pdf' });
    expect(pdf.status).toBe(400);
    expect(pdf.body.error.code).toBe('INVALID_FILE_TYPE');
  });

  test('acepta .csv aunque el navegador lo mande como application/octet-stream', async () => {
    const res = await upload(GOOD, { dryRun: true, contentType: 'application/octet-stream' });
    expect(res.status).toBe(200);
  });

  test('solo admin: vendedor 403, sin sesión 401', async () => {
    const { authHeader } = await loginAs('vendedor');
    expect((await upload(GOOD, { auth: authHeader })).status).toBe(403);
    expect((await upload(GOOD, { auth: null })).status).toBe(401);
  });
});
