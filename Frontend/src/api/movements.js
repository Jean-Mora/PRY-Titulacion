import { http } from './http.js';

/**
 * Movimientos de inventario y kárdex (incremento 3).
 *
 * Movimiento: { _id, type: 'entrada'|'salida'|'ajuste', reason, quantity,
 *   stockAfter, price, reference, createdAt, product: { _id, name, sku },
 *   variant: { _id, sku, label }, user: { _id, name } }
 *   quantity: entrada/salida positivo; ajuste con signo (+3 / -2).
 *   price: precio unitario guardado al vender (solo salidas; lo pone el servidor,
 *     POST no lo acepta). null en entradas, ajustes y ventas antiguas.
 *
 *   POST /api/movements                              (admin; vendedor solo 'salida')
 *     entrada/salida: { type, productId, variantId, quantity, reference? }
 *     ajuste:         { type, productId, variantId, countedStock, reference? }
 *     → 201 { movement, product: { _id, sku, name, stock, stockMin }, variant: { _id, sku, label, stock } }
 *     Errores: 409 INSUFFICIENT_STOCK, 400 COUNT_UNCHANGED, 404 PRODUCT_NOT_FOUND / VARIANT_NOT_FOUND.
 *   GET  /api/movements?page&limit&from&to&type&productId   (admin) → página, más reciente primero
 *   GET  /api/products/:id/kardex?variantId&page&limit       → { product, items, page, limit, total, pages }, más antiguo primero
 *   GET  /api/products/alerts → { items: [{ productId, variantId, sku, name, label, stock, stockMin }] }
 */

function toQuery(params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  }
  const qs = query.toString();
  return qs ? `?${qs}` : '';
}

/** El motivo (compra/venta/conteo) lo pone el backend según el tipo. */
export function createMovement(body) {
  return http.post('/api/movements', body);
}

export function listMovements(params, opts) {
  return http.get(`/api/movements${toQuery(params)}`, opts);
}

export function getKardex(productId, params, opts) {
  return http.get(`/api/products/${productId}/kardex${toQuery(params)}`, opts);
}

export async function listStockAlerts(opts) {
  return (await http.get('/api/products/alerts', opts)).items;
}

/**
 * Configuración del inventario (admin y vendedor).
 *   GET /api/movements/settings → { allowNegativeStock }
 * Con allowNegativeStock la venta no se bloquea por falta de stock: el stock
 * puede quedar negativo (faltante que se corrige con una entrada o un ajuste).
 */
export function getInventorySettings(opts) {
  return http.get('/api/movements/settings', opts);
}
