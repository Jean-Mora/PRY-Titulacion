import { http } from './http.js';

/**
 * Catálogo público (incremento 4). Solo productos activos; nunca incluye
 * costo, stock mínimo ni "active" (Arquitectura §5.6).
 *
 *   GET /api/catalog?q&category&minPrice&maxPrice&tag&available&sort&page&limit
 *     sort: relevancia (defecto) | precio-asc | precio-desc | nombre | recientes
 *     → { items, page, limit, total, pages, category }
 *       item: { _id, slug, sku, name, price, imageUrl, category: { name, slug },
 *               tags ('nuevo' | 'oferta'), stock, available, lastUnits, variantsCount }
 *       category: { name, slug, description } si se filtró por categoría, si no null
 *     404 CATEGORY_NOT_FOUND · 400 VALIDATION_ERROR si minPrice > maxPrice.
 *   GET /api/catalog/:slug
 *     → { product: { …item, description,
 *                    variants: [{ _id, sku, label, color, size, model, stock, available, lastUnits }] } }
 *     404 PRODUCT_NOT_FOUND si no existe o está inactivo.
 *
 * stock = suma de las variantes, cada una recortada a 0 (el público no ve faltantes).
 * lastUnits = 0 < stock ≤ stockMin, sin revelar el mínimo.
 */

function toQuery(params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  }
  const qs = query.toString();
  return qs ? `?${qs}` : '';
}

export function listCatalog(params, opts) {
  return http.get(`/api/catalog${toQuery(params)}`, opts);
}

export async function getCatalogProduct(slug, opts) {
  return (await http.get(`/api/catalog/${encodeURIComponent(slug)}`, opts)).product;
}
