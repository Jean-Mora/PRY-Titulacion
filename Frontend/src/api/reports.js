import { http } from './http.js';

/**
 * Reportes del panel (incremento 6). Solo administrador: un vendedor recibe 403.
 * Contrato acordado con el backend (módulo reports, sin modelo propio).
 *
 * Fechas: from/to en AAAA-MM-DD, hora de Ecuador. Sin fechas: últimos 30 días.
 * from > to → 400 VALIDATION_ERROR. categoryId = id de categoría (opcional).
 * "Venta" = salida por venta de mostrador o por cotización.
 * No hay montos de venta por producto: el movimiento no guarda el precio.
 *
 * GET /api/reports/stock-minimo?categoryId
 *   → { items: [{ productId, variantId, sku, name, label, stock, stockMin, missing,
 *        category: { _id, name } | null }], summary: { variants, outOfStock } }
 *     Orden: stock ascendente. missing = stockMin − stock.
 *
 * GET /api/reports/mas-vendidos?from&to&categoryId&limit (10; máx. 100)
 *   → { from, to, days, summary: { units, sales, products },
 *        items: [{ productId, sku, name, category, units, sales, quotationUnits,
 *          stock, perDay, coverageDays, rotation | null,
 *          variants: [{ variantId, sku, label, units }] }] }
 *     Una fila por producto. coverageDays = días que dura el stock al ritmo del
 *     período (0 si no hay stock). rotation = unidades / stock promedio.
 *
 * GET /api/reports/sin-movimiento?days (30; 1–365)&categoryId
 *   → { days, since, summary: { products, units, value },
 *        items: [{ productId, sku, name, category, stock, value, lastSaleAt | null, daysWithoutSale }] }
 *     Productos activos con stock sin ventas desde `since`. value = stock × costo.
 *     lastSaleAt null = nunca se vendió (daysWithoutSale cuenta desde su creación).
 *     Orden: value descendente. Sin paginar.
 *
 * GET /api/reports/conversion?from&to
 *   → { from, to, total, byStatus: { recibida, confirmada, vendida, cancelada },
 *        conversionRate, closedRate (en %, p. ej. 33.3; null sin datos),
 *        quotedAmount, soldAmount, averageHoursToSale | null }
 *     Cotizaciones CREADAS en el período. closedRate = vendidas / (vendidas + canceladas).
 *
 * Tipo desconocido → 404 ROUTE_NOT_FOUND.
 */

export const REPORT_TYPES = ['mas-vendidos', 'stock-minimo', 'sin-movimiento', 'conversion'];

function toQuery(params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  }
  const qs = query.toString();
  return qs ? `?${qs}` : '';
}

export function getReport(type, params, opts) {
  if (!REPORT_TYPES.includes(type)) throw new Error(`Reporte desconocido: ${type}`);
  return http.get(`/api/reports/${type}${toQuery(params)}`, opts);
}
