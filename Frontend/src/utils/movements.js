/** Textos de los movimientos de inventario, en un solo lugar. */

export const TYPE_LABELS = { entrada: 'Entrada', salida: 'Salida', ajuste: 'Ajuste' };
export const TYPE_TONES = { entrada: 'success', salida: 'brand', ajuste: 'warning' };
export const REASON_LABELS = { compra: 'Compra', venta: 'Venta', cotizacion: 'Cotización', conteo: 'Conteo físico' };

/**
 * Cantidad con signo según el efecto en el stock:
 * entrada +5, salida −3, ajuste con su signo (+2 / −1).
 */
export function signedQuantity({ type, quantity }) {
  if (type === 'salida') return -Math.abs(quantity);
  if (type === 'entrada') return Math.abs(quantity);
  return quantity;
}

export function formatSigned(n) {
  if (n > 0) return `+${n}`;
  if (n < 0) return `−${Math.abs(n)}`;
  return '0';
}

/** Stock para mostrar: el negativo con signo menos tipográfico (−2), nunca "Agotado" a secas. */
export function formatStock(n) {
  return n < 0 ? `−${Math.abs(n)}` : String(n);
}
