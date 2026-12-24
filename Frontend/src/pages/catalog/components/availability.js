/**
 * Disponibilidad pública de un producto o variante.
 * El backend nunca envía al catálogo stock negativo (un faltante llega como 0)
 * ni el stock mínimo: "Últimas unidades" viene ya decidido en lastUnits.
 * Igual se recorta a 0 aquí: un admin con sesión que abre el catálogo en la
 * misma pestaña recibe por el socket los valores reales.
 */
export function availability(item) {
  if (item.available === false || !(item.stock > 0)) return 'agotado';
  if (item.lastUnits) return 'ultimas';
  return 'disponible';
}

export const AVAILABILITY = {
  disponible: { label: 'Disponible', icon: 'check', className: 'text-green-700 dark:text-green-400' },
  ultimas: { label: 'Últimas unidades', icon: 'warning', className: 'text-amber-800 dark:text-amber-300' },
  agotado: { label: 'Agotado', icon: 'close', className: 'text-red-600 dark:text-red-400' },
};

/**
 * Aplica un evento stock:updated a un producto del catálogo (tarjeta o detalle).
 * { productId, variantId, stock, productStock, lastUnits, productLastUnits }
 */
export function applyCatalogStock(product, event) {
  const { productId, variantId, stock, productStock, lastUnits, productLastUnits } = event;
  if (!product || String(product._id) !== String(productId)) return product;
  const next = { ...product };

  if (Array.isArray(product.variants)) {
    next.variants = product.variants.map((v) => {
      if (String(v._id) !== String(variantId)) return v;
      const s = Math.max(0, stock ?? v.stock);
      return { ...v, stock: s, available: s > 0, ...(lastUnits !== undefined ? { lastUnits: s > 0 && lastUnits } : {}) };
    });
  }

  const total = productStock ?? next.variants?.reduce((sum, v) => sum + Math.max(0, v.stock || 0), 0);
  if (total !== undefined) {
    next.stock = Math.max(0, total);
    next.available = next.stock > 0;
  }
  if (productLastUnits !== undefined) next.lastUnits = next.available && productLastUnits;
  else if (!next.available) next.lastUnits = false;
  return next;
}
