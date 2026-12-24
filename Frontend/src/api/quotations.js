import { http } from './http.js';

/**
 * Cotizaciones (incremento 5). Admin y vendedor, con sesión.
 *
 * quotation: { _id, code: 'COT-000001', customer: { name, phone },
 *   items: [{ productId, variantId, sku, name, label, price, quantity, subtotal, stock? }],
 *   total, status: 'recibida'|'confirmada'|'vendida'|'cancelada', nextStatuses,
 *   history: [{ status, at, user: { _id, name } }], createdBy: { _id, name },
 *   createdAt, updatedAt }
 *   - En el detalle (GET /:id, POST, PATCH) cada ítem trae stock (actual, puede ser
 *     negativo; null si la variante ya no existe). La lista no trae history.
 *   - name es solo el nombre del producto; label la variante ('Única' si no tiene).
 *   - El enlace de WhatsApp al cliente lo arma el frontend (utils/quotations.js).
 *   - El teléfono se guarda como se escribe (7 a 15 dígitos).
 *
 *   GET   /api/quotations?page&limit&status&q&from&to  → { items, page, limit, total, pages }
 *   GET   /api/quotations/:id                          → { quotation }
 *   POST  /api/quotations { customer, items: [{ productId, variantId, quantity }] } → 201 { quotation }
 *         (sin precio: el servidor copia nombre y precio actuales; variantes repetidas se suman)
 *   PATCH /api/quotations/:id { customer?, items? }     → { quotation }
 *         (items reemplaza la lista; los que ya estaban conservan su precio acordado)
 *   PATCH /api/quotations/:id/status { status }         → { quotation }
 *
 * Errores: 409 INVALID_TRANSITION · QUOTATION_LOCKED · QUOTATION_CHANGED (recargar) ·
 * ITEM_UNAVAILABLE · INSUFFICIENT_STOCK (solo con ALLOW_NEGATIVE_STOCK=false) ·
 * 400 PRODUCT_INACTIVE · 404 QUOTATION_NOT_FOUND / PRODUCT_NOT_FOUND / VARIANT_NOT_FOUND.
 * Vender descuenta todos los ítems o ninguno (salida, reason 'cotizacion', reference = código).
 */

function toQuery(params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  }
  const qs = query.toString();
  return qs ? `?${qs}` : '';
}

export function listQuotations(params, opts) {
  return http.get(`/api/quotations${toQuery(params)}`, opts);
}

export async function getQuotation(id, opts) {
  return (await http.get(`/api/quotations/${id}`, opts)).quotation;
}

export async function createQuotation(body) {
  return (await http.post('/api/quotations', body)).quotation;
}

export async function updateQuotation(id, body) {
  return (await http.patch(`/api/quotations/${id}`, body)).quotation;
}

export async function changeQuotationStatus(id, status) {
  return (await http.patch(`/api/quotations/${id}/status`, { status })).quotation;
}
