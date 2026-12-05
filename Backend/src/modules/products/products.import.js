/**
 * Importación masiva de productos desde CSV (POST /api/products/import).
 *
 * Formato (una fila por producto, o una fila por variante):
 *
 *   sku;nombre;categoria;precio;costo;stock_minimo;descripcion;etiquetas;activo;variante_sku;color;tamano;modelo
 *
 *  - Obligatorias: sku, nombre, categoria, precio. El resto es opcional.
 *  - categoria: nombre o slug de una categoría existente (no se crean solas).
 *  - precio/costo: "1.50" o "1,50" (coma decimal de Excel); se ignora "$".
 *  - etiquetas: "nuevo", "oferta" o ambas separadas por coma / punto y coma / barra.
 *  - activo: si/no (vacío = si).
 *  - Variantes: varias filas con el MISMO sku forman un producto con varias
 *    variantes; los datos del producto se toman de la primera fila. Si falta
 *    variante_sku se genera SKU-1, SKU-2…
 *  - El stock NO se importa: siempre empieza en 0 y se carga con movimientos
 *    de entrada (incremento 3), para que el kárdex tenga el origen de cada unidad.
 *
 * Modo vista previa (dryRun): valida todo y devuelve el reporte sin guardar.
 * Modo importar: crea los productos válidos y reporta los que no se pudieron
 * crear, fila por fila (número de línea del archivo, la cabecera es la 1).
 */
const AppError = require('../../utils/AppError');
const { parseCsv } = require('../../utils/csv');
const { slugify } = require('../../utils/slugify');
const Category = require('../categories/categories.model');
const Product = require('./products.model');
const productsService = require('./products.service');
const { createProductBody } = require('./products.schema');

const MAX_ROWS = 1000;

/** Columna canónica → nombres aceptados en la cabecera (ya normalizados). */
const COLUMNS = {
  sku: ['sku', 'codigo'],
  name: ['nombre', 'name', 'producto'],
  category: ['categoria', 'category'],
  price: ['precio', 'price', 'pvp'],
  cost: ['costo', 'cost'],
  stockMin: ['stock_minimo', 'stockmin', 'minimo', 'stock_min'],
  description: ['descripcion', 'description'],
  tags: ['etiquetas', 'tags'],
  active: ['activo', 'active'],
  variantSku: ['variante_sku', 'sku_variante', 'variant_sku'],
  color: ['color'],
  size: ['tamano', 'talla', 'size'],
  model: ['modelo', 'model'],
};
const REQUIRED = ['sku', 'name', 'category', 'price'];

/** Nombre de la columna en español, para los mensajes de error. */
const LABELS = {
  sku: 'sku',
  name: 'nombre',
  category: 'categoria',
  price: 'precio',
  cost: 'costo',
  stockMin: 'stock_minimo',
  description: 'descripcion',
  tags: 'etiquetas',
  active: 'activo',
  variantSku: 'variante_sku',
  color: 'color',
  size: 'tamano',
  model: 'modelo',
};

/** Columnas del archivo de ejemplo que ofrece el frontend. */
const TEMPLATE_HEADER = Object.values(LABELS);

function normalizeHeader(h) {
  return slugify(h).replace(/-/g, '_');
}

/** Mapa índice de columna → nombre canónico. */
function mapHeader(header) {
  const aliases = new Map();
  for (const [key, names] of Object.entries(COLUMNS)) for (const n of names) aliases.set(n, key);

  const map = {};
  const ignored = [];
  header.forEach((raw, index) => {
    const key = aliases.get(normalizeHeader(raw));
    if (key && map[key] === undefined) map[key] = index;
    else if (raw) ignored.push(raw);
  });

  const missing = REQUIRED.filter((k) => map[k] === undefined);
  if (missing.length > 0) {
    throw AppError.badRequest(
      `Al archivo le faltan columnas obligatorias: ${missing.map((k) => LABELS[k]).join(', ')}.`,
      missing.map((k) => ({ field: LABELS[k], message: 'Columna obligatoria' })),
      'CSV_MISSING_COLUMNS',
    );
  }
  return { map, ignored };
}

function readRow(map, values) {
  const row = {};
  for (const [key, index] of Object.entries(map)) row[key] = (values[index] ?? '').trim();
  return row;
}

/** "1,50" / "$ 1.50" / "1.234,50" → "1.50" / "1.50" / "1234.50" (texto: zod lo convierte y valida). */
function parseMoney(raw) {
  let v = raw.replace(/[$\s]/g, '');
  if (v.includes(',') && v.includes('.')) {
    // El separador que va al final es el decimal.
    v = v.lastIndexOf(',') > v.lastIndexOf('.') ? v.replace(/\./g, '').replace(',', '.') : v.replace(/,/g, '');
  } else if (v.includes(',')) {
    v = v.replace(',', '.');
  }
  return v;
}

const YES = new Set(['si', 'sí', 's', 'true', '1', 'x', 'yes']);
const NO = new Set(['no', 'n', 'false', '0']);

function parseActive(raw) {
  const v = raw.toLowerCase();
  if (v === '' || YES.has(v)) return { value: true };
  if (NO.has(v)) return { value: false };
  return { error: 'Escribe "si" o "no".' };
}

function parseTags(raw) {
  if (!raw) return { value: [] };
  const tags = [...new Set(raw.split(/[,;|/]/).map((t) => slugify(t)).filter(Boolean))];
  const unknown = tags.filter((t) => !Product.TAGS.includes(t));
  if (unknown.length) return { error: `Etiqueta desconocida: ${unknown.join(', ')}. Usa "nuevo" u "oferta".` };
  return { value: tags };
}

/** Agrupa filas por SKU de producto, conservando el orden del archivo. */
function groupBySku(rows) {
  const groups = new Map();
  for (const r of rows) {
    const key = r.data.sku.toUpperCase();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  return [...groups.values()];
}

/** Traduce la ruta de un error de zod a { línea, columna }. */
function locateIssue(issue, group, variantLines) {
  const [first, index, sub] = issue.path;
  if (first === 'variants' && typeof index === 'number') {
    return { line: variantLines[index] ?? group[0].line, column: LABELS[sub === 'sku' ? 'variantSku' : sub] ?? 'variante_sku' };
  }
  const column = { categoryId: 'categoria', stockMin: 'stock_minimo' }[first] ?? LABELS[first] ?? String(first ?? '');
  return { line: group[0].line, column };
}

/**
 * Convierte un grupo de filas en el cuerpo de POST /api/products.
 * Devuelve { body, errors }.
 */
function buildProduct(group, categories) {
  const head = group[0].data;
  const line = group[0].line;
  const errors = [];
  const err = (column, message, at = line) => errors.push({ line: at, sku: head.sku, column, message });

  const category = categories.get(slugify(head.category));
  if (!head.category) err('categoria', 'Falta la categoría.');
  else if (!category) err('categoria', `La categoría "${head.category}" no existe. Créala primero en Categorías.`);

  const active = parseActive(head.active ?? '');
  if (active.error) err('activo', active.error);
  const tags = parseTags(head.tags ?? '');
  if (tags.error) err('etiquetas', tags.error);

  // Variantes: filas con variante_sku, color, tamaño o modelo.
  const variantRows = group.filter((r) => r.data.variantSku || r.data.color || r.data.size || r.data.model);
  if (group.length > 1 && variantRows.length !== group.length) {
    const bad = group.find((r) => !variantRows.includes(r));
    err('variante_sku', 'Hay varias filas con este SKU: cada una debe describir una variante (variante_sku, color, tamaño o modelo).', bad.line);
  }
  const variants = variantRows.map((r, i) => ({
    sku: r.data.variantSku || `${head.sku}-${i + 1}`,
    color: r.data.color || '',
    size: r.data.size || '',
    model: r.data.model || '',
  }));
  const variantLines = variantRows.map((r) => r.line);

  const candidate = {
    sku: head.sku,
    name: head.name,
    categoryId: category ? String(category._id) : '000000000000000000000000',
    price: head.price === '' ? undefined : parseMoney(head.price),
    ...(head.cost ? { cost: parseMoney(head.cost) } : {}),
    ...(head.stockMin ? { stockMin: head.stockMin } : {}),
    ...(head.description ? { description: head.description } : {}),
    tags: tags.value ?? [],
    active: active.value ?? true,
    ...(variants.length ? { variants } : {}),
  };

  const parsed = createProductBody.safeParse(candidate);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const where = locateIssue(issue, group, variantLines);
      const message = issue.path[0] === 'price' && head.price === '' ? 'Falta el precio.' : issue.message;
      err(where.column, message, where.line);
    }
  }

  return {
    body: parsed.success && errors.length === 0 ? parsed.data : null,
    errors,
    summary: {
      line,
      sku: head.sku.toUpperCase(),
      name: head.name,
      category: category?.name ?? head.category,
      price: parsed.success ? parsed.data.price : null,
      variants: Math.max(variants.length, 1),
    },
  };
}

/** SKUs que se repiten entre productos distintos del mismo archivo. */
function findInFileDuplicates(built) {
  const owner = new Map();
  for (const b of built) {
    const skus = new Set([b.summary.sku, ...(b.body?.variants ?? []).map((v) => v.sku)]);
    for (const s of skus) {
      const first = owner.get(s);
      if (first && first !== b) {
        b.errors.push({ line: b.summary.line, sku: b.summary.sku, column: 'sku', message: `El SKU ${s} ya aparece en la línea ${first.summary.line} para otro producto.` });
        b.body = null;
      } else if (!first) {
        owner.set(s, b);
      }
    }
  }
}

/** SKUs del archivo que ya existen en la base. */
async function findExisting(built) {
  const candidates = built.filter((b) => b.body);
  const skus = candidates.flatMap((b) => [b.body.sku, ...(b.body.variants ?? []).map((v) => v.sku)]);
  if (skus.length === 0) return;
  const existing = await Product.find({ $or: [{ sku: { $in: skus } }, { 'variants.sku': { $in: skus } }] })
    .select('sku name variants.sku')
    .lean();
  const usedBy = new Map();
  for (const p of existing) for (const s of [p.sku, ...p.variants.map((v) => v.sku)]) usedBy.set(s, p.name);

  for (const b of candidates) {
    const clash = [b.body.sku, ...(b.body.variants ?? []).map((v) => v.sku)].find((s) => usedBy.has(s));
    if (clash) {
      b.errors.push({
        line: b.summary.line,
        sku: b.summary.sku,
        column: 'sku',
        message: `El SKU ${clash} ya existe (producto "${usedBy.get(clash)}"). La importación no modifica productos existentes.`,
      });
      b.body = null;
    }
  }
}

/**
 * Valida (y si dryRun es false, importa) un CSV.
 * @param {Buffer} buffer Contenido del archivo.
 * @param {{ dryRun: boolean }} options
 */
async function importCsv(buffer, { dryRun }) {
  const { header, rows, delimiter } = parseCsv(buffer);
  if (header.length === 0) throw AppError.badRequest('El archivo está vacío.', undefined, 'CSV_EMPTY');
  if (rows.length === 0) throw AppError.badRequest('El archivo solo tiene la cabecera; no hay productos.', undefined, 'CSV_EMPTY');
  if (rows.length > MAX_ROWS) {
    throw AppError.badRequest(`El archivo tiene ${rows.length} filas; el máximo por importación es ${MAX_ROWS}. Divídelo en varios archivos.`, undefined, 'CSV_TOO_MANY_ROWS');
  }

  const { map, ignored } = mapHeader(header);
  const parsedRows = rows.map((r) => ({ line: r.line, data: readRow(map, r.values) }));

  // Filas sin SKU no se pueden agrupar: se reportan aparte.
  const errors = [];
  const withSku = [];
  for (const r of parsedRows) {
    if (r.data.sku) withSku.push(r);
    else errors.push({ line: r.line, sku: '', column: 'sku', message: 'Falta el SKU.' });
  }

  const categories = new Map();
  for (const c of await Category.find().select('name slug').lean()) {
    categories.set(c.slug, c);
    categories.set(slugify(c.name), c);
  }

  const built = groupBySku(withSku).map((group) => buildProduct(group, categories));
  findInFileDuplicates(built);
  await findExisting(built);

  let created = 0;
  if (!dryRun) {
    for (const b of built.filter((x) => x.body)) {
      try {
        await productsService.create(b.body);
        created += 1;
      } catch (e) {
        if (!(e instanceof AppError)) throw e;
        b.errors.push({ line: b.summary.line, sku: b.summary.sku, column: 'sku', message: e.message });
        b.body = null;
      }
    }
  }

  for (const b of built) errors.push(...b.errors);
  errors.sort((a, b) => a.line - b.line);

  return {
    dryRun,
    delimiter,
    rows: rows.length,
    ignoredColumns: ignored,
    valid: built.filter((b) => b.body).map((b) => b.summary),
    invalidProducts: built.filter((b) => !b.body).length + errors.filter((e) => !e.sku).length,
    errors,
    created,
  };
}

module.exports = { importCsv, MAX_ROWS, TEMPLATE_HEADER, parseMoney };
