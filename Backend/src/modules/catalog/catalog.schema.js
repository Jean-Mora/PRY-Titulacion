/**
 * Validación del catálogo público. Los filtros viven en la URL del frontend y
 * pueden llegar vacíos (?minPrice=&q=): un parámetro vacío es "sin filtro".
 */
const { z } = require('zod');
const { TAGS } = require('../products/products.model');

const SORTS = ['relevancia', 'precio-asc', 'precio-desc', 'nombre', 'recientes'];

const optional = (schema) => z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), schema.optional());

const slug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { error: 'Dirección inválida' })
  .max(200);

const price = z.coerce.number({ error: 'El precio debe ser un número' }).min(0, { error: 'El precio no puede ser negativo' });

const listCatalogQuery = z
  .object({
    q: optional(z.string().trim().max(80)),
    category: optional(slug),
    minPrice: optional(price),
    maxPrice: optional(price),
    tag: optional(z.enum(TAGS, { error: 'La etiqueta debe ser nuevo u oferta' })),
    available: optional(z.enum(['true', 'false']).transform((v) => v === 'true')),
    sort: optional(z.enum(SORTS, { error: `El orden debe ser ${SORTS.join(', ')}` })),
    page: optional(z.coerce.number().int().min(1)),
    limit: optional(z.coerce.number().int().min(1).max(100)),
  })
  .transform((q) => ({ ...q, sort: q.sort ?? 'relevancia', page: q.page ?? 1, limit: q.limit ?? 24 }))
  .refine((q) => q.minPrice === undefined || q.maxPrice === undefined || q.minPrice <= q.maxPrice, {
    error: 'El precio mínimo es mayor que el máximo',
    path: ['minPrice'],
  });

const slugParams = z.object({ slug });

module.exports = { listCatalogQuery, slugParams, SORTS };
