/**
 * Catálogo público: GET /api/catalog y GET /api/catalog/:slug (sin sesión).
 */
const request = require('supertest');
const { createApp } = require('../../src/app');
const { Category, Product } = require('../../src/models');
const { useTestDB } = require('../helpers/db');

useTestDB();

const app = createApp({ loginRateLimit: 1000 });

let utiles;
let arte;

beforeEach(async () => {
  utiles = await Category.create({ name: 'Útiles escolares', description: 'Para la escuela' });
  arte = await Category.create({ name: 'Arte' });
  // Uno por uno para que createdAt respete este orden.
  await Product.create({
    sku: 'CUA-100', name: 'Cuaderno universitario', description: 'Tapa dura, 100 hojas', categoryId: utiles._id,
    price: 1.5, cost: 0.9, stockMin: 5, tags: ['oferta'],
    variants: [{ sku: 'CUA-100-AZ', color: 'Azul', size: 'A4', stock: 10 }, { sku: 'CUA-100-RO', color: 'Rojo', stock: 3 }],
  });
  await Product.create({ sku: 'LAP-1', name: 'Lápiz HB', categoryId: utiles._id, price: 0.35, cost: 0.1, stockMin: 5, tags: ['nuevo'], variants: [{ sku: 'LAP-1', stock: 4 }] });
  await Product.create({ sku: 'TEM-6', name: 'Témperas', description: 'Incluye pincel y lápiz', categoryId: arte._id, price: 4, cost: 2.5, variants: [{ sku: 'TEM-6', stock: 0 }] });
  await Product.create({ sku: 'ABA-1', name: 'Ábaco', categoryId: utiles._id, price: 6, variants: [{ sku: 'ABA-1', stock: 2 }] });
  await Product.create({ sku: 'OCU-1', name: 'Cuaderno oculto', categoryId: utiles._id, price: 1, active: false, variants: [{ sku: 'OCU-1', stock: 9 }] });
});

const get = (query = {}) => request(app).get('/api/catalog').query(query);
const names = async (query) => {
  const res = await get(query);
  expect(res.status).toBe(200);
  return res.body.items.map((p) => p.name);
};

describe('GET /api/catalog', () => {
  test('sin sesión lista solo los activos, en orden alfabético español', async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.body.items.map((p) => p.name)).toEqual(['Ábaco', 'Cuaderno universitario', 'Lápiz HB', 'Témperas']);
    expect(res.body).toMatchObject({ total: 4, page: 1, limit: 24, pages: 1, category: null });
  });

  test('cada producto trae exactamente los campos públicos: ni costo, ni stockMin, ni activo', async () => {
    const res = await get({ q: 'cuaderno' });
    const [item] = res.body.items;
    expect(Object.keys(item).sort()).toEqual(
      ['_id', 'available', 'category', 'imageUrl', 'lastUnits', 'name', 'price', 'sku', 'slug', 'stock', 'tags', 'variantsCount'].sort(),
    );
    expect(item).toMatchObject({
      name: 'Cuaderno universitario', price: 1.5, stock: 13, available: true, lastUnits: false, variantsCount: 2,
      tags: ['oferta'], category: { name: 'Útiles escolares', slug: 'utiles-escolares' },
    });
  });

  test('"Últimas unidades" y agotado se calculan con el stock', async () => {
    const items = Object.fromEntries((await get()).body.items.map((p) => [p.name, p]));
    expect(items['Lápiz HB']).toMatchObject({ stock: 4, available: true, lastUnits: true }); // 4 ≤ mínimo 5
    expect(items['Témperas']).toMatchObject({ stock: 0, available: false, lastUnits: false });
    expect(items['Ábaco']).toMatchObject({ stock: 2, lastUnits: false }); // sin stock mínimo configurado
  });

  test('un faltante (stock negativo) se ve como 0 y no le resta a las demás variantes', async () => {
    await Product.updateOne({ sku: 'CUA-100' }, { $set: { 'variants.1.stock': -4 } });
    expect((await get({ q: 'cuaderno' })).body.items[0].stock).toBe(10);
    const detail = await request(app).get('/api/catalog/cuaderno-universitario-cua-100');
    expect(detail.body.product.variants.map((v) => v.stock)).toEqual([10, 0]);
  });
});

describe('búsqueda', () => {
  test.each([
    ['lapiz', ['Lápiz HB', 'Témperas']], // sin tilde; primero por nombre, luego por descripción
    ['LÁPIZ', ['Lápiz HB', 'Témperas']],
    ['cuad', ['Cuaderno universitario']], // parte de una palabra
    ['abaco', ['Ábaco']], // la tilde está en una mayúscula
    ['cuaderno azul', ['Cuaderno universitario']], // el color está en la variante
    ['cua-100-ro', ['Cuaderno universitario']], // SKU de variante
    ['arte', ['Témperas']], // nombre de la categoría
    ['cuaderno témperas', []], // todas las palabras deben coincidir
    ['zzz', []],
  ])('"%s" → %j', async (q, expected) => {
    expect(await names({ q })).toEqual(expected);
  });

  test('los símbolos se buscan tal cual, no como expresión regular', async () => {
    for (const q of ['.*', '(', '[a-z]+', '$ne', '\\']) expect(await names({ q })).toEqual([]);
  });
});

describe('filtros', () => {
  test('por categoría (slug), con los datos de la categoría para el encabezado', async () => {
    const res = await get({ category: 'utiles-escolares' });
    expect(res.body.total).toBe(3);
    expect(res.body.category).toEqual({ name: 'Útiles escolares', slug: 'utiles-escolares', description: 'Para la escuela' });
  });

  test('categoría inexistente → 404', async () => {
    const res = await get({ category: 'juguetes' });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('CATEGORY_NOT_FOUND');
  });

  test('por rango de precio, con los límites incluidos', async () => {
    expect(await names({ minPrice: 1.5, maxPrice: 4 })).toEqual(['Cuaderno universitario', 'Témperas']);
    expect(await names({ maxPrice: 1 })).toEqual(['Lápiz HB']);
  });

  test('por etiqueta y por disponibilidad', async () => {
    expect(await names({ tag: 'nuevo' })).toEqual(['Lápiz HB']);
    expect(await names({ available: 'true' })).toEqual(['Ábaco', 'Cuaderno universitario', 'Lápiz HB']);
    expect(await names({ available: 'false' })).toEqual(['Témperas']);
  });

  test('se combinan', async () => {
    expect(await names({ category: 'utiles-escolares', maxPrice: 2, available: 'true', q: 'a' })).toEqual(['Cuaderno universitario', 'Lápiz HB']);
  });

  test('los parámetros vacíos se ignoran (maxPrice= no es "hasta 0")', async () => {
    const res = await request(app).get('/api/catalog?q=&category=&minPrice=&maxPrice=&tag=&available=&sort=&page=&limit=');
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(4);
  });

  test.each([
    ['mínimo mayor que máximo', { minPrice: 5, maxPrice: 1 }],
    ['precio negativo', { minPrice: -1 }],
    ['precio que no es número', { maxPrice: 'barato' }],
    ['etiqueta desconocida', { tag: 'usado' }],
    ['orden desconocido', { sort: 'cost' }],
    ['límite excesivo', { limit: 1000 }],
    ['categoría como objeto', { 'category[$ne]': 'x' }],
  ])('%s', async (name, query) => {
    const res = await get(query);
    // El intento de inyección se ignora (no es el parámetro "category"); lo demás es 400.
    if (name === 'categoría como objeto') expect(res.body.total).toBe(4);
    else expect(res.status).toBe(400);
  });
});

describe('orden y paginación', () => {
  test('por precio, nombre y recientes', async () => {
    expect(await names({ sort: 'precio-asc' })).toEqual(['Lápiz HB', 'Cuaderno universitario', 'Témperas', 'Ábaco']);
    expect(await names({ sort: 'precio-desc' })).toEqual(['Ábaco', 'Témperas', 'Cuaderno universitario', 'Lápiz HB']);
    expect(await names({ sort: 'recientes' })).toEqual(['Ábaco', 'Témperas', 'Lápiz HB', 'Cuaderno universitario']);
  });

  test('con precios y nombres iguales, las páginas no repiten ni saltan productos', async () => {
    await Product.create(Array.from({ length: 10 }, (_, i) => ({ sku: `CLIP-${i}`, name: 'Clip', categoryId: arte._id, price: 0.1 })));
    const seen = [];
    for (const page of [1, 2, 3, 4]) {
      const res = await get({ q: 'clip', sort: 'precio-asc', limit: 3, page });
      expect(res.body).toMatchObject({ total: 10, pages: 4 });
      seen.push(...res.body.items.map((p) => p.sku));
    }
    expect(new Set(seen).size).toBe(10);
  });
});

describe('GET /api/catalog/:slug', () => {
  test('detalle con variantes y solo campos públicos', async () => {
    const res = await request(app).get('/api/catalog/cuaderno-universitario-cua-100');
    expect(res.status).toBe(200);
    const { product } = res.body;
    expect(product).toMatchObject({ description: 'Tapa dura, 100 hojas', stock: 13, category: { slug: 'utiles-escolares' } });
    expect(product.variants.map(({ label, stock, lastUnits }) => [label, stock, lastUnits])).toEqual([['Azul · A4', 10, false], ['Rojo', 3, true]]);
    expect(Object.keys(product.variants[0]).sort()).toEqual(
      ['_id', 'available', 'color', 'label', 'lastUnits', 'model', 'size', 'sku', 'stock'].sort(),
    );
    expect(JSON.stringify(res.body)).not.toMatch(/"(cost|stockMin|active|createdAt|updatedAt)"/);
  });

  test('inactivo o inexistente → el mismo 404', async () => {
    const hidden = await request(app).get('/api/catalog/cuaderno-oculto-ocu-1');
    const missing = await request(app).get('/api/catalog/no-existe');
    expect(hidden.status).toBe(404);
    expect(hidden.body).toEqual(missing.body);
    expect(hidden.body.error.code).toBe('PRODUCT_NOT_FOUND');
  });

  test('dirección con formato inválido → 400', async () => {
    expect((await request(app).get('/api/catalog/%24ne')).status).toBe(400);
  });
});

test('es de solo lectura: no hay POST, PATCH ni DELETE', async () => {
  for (const method of ['post', 'patch', 'delete']) {
    expect((await request(app)[method]('/api/catalog/lapiz-hb-lap-1')).status).toBe(404);
  }
});

test('los índices del catálogo existen y MongoDB los usa', async () => {
  const stages = (plan) => [plan.stage, ...[plan.inputStage, ...(plan.inputStages ?? [])].filter(Boolean).flatMap(stages)];
  const explain = async (match) => stages((await Product.find(match).explain('queryPlanner')).queryPlanner.winningPlan);
  expect(await explain({ active: true, categoryId: utiles._id, price: { $gte: 1, $lte: 2 } })).toContain('IXSCAN');
  expect(await explain({ active: true, price: { $lte: 2 } })).toContain('IXSCAN');
});
