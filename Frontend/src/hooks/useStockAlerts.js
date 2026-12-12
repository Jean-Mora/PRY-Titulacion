import { useState } from 'react';
import { listStockAlerts } from '../api/movements.js';
import { useFetch } from './useFetch.js';
import { useStockLive } from './useStockLive.js';

const byStock = (a, b) => a.stock - b.stock || a.name.localeCompare(b.name);

/** Estado de una variante en alerta: 'faltante' (negativo), 'agotado' (0) o 'bajo' (≤ mínimo). */
export function alertStatus(stock) {
  if (stock < 0) return 'faltante';
  if (stock === 0) return 'agotado';
  return 'bajo';
}

/**
 * Variantes en o bajo su stock mínimo, en vivo (Arquitectura §5).
 *
 * - Al abrir: GET /api/products/alerts.
 * - stock:low: agrega (o actualiza) la variante y la marca como nueva.
 * - stock:updated: si se repone sobre el mínimo sale de la lista; si no, se
 *   actualiza su número.
 *
 * Lo usan las alertas del panel y la vista de stock de Productos.
 */
export function useStockAlerts() {
  const { data, error, loading, reload, setData } = useFetch((signal) => listStockAlerts({ signal }), []);
  const [fresh, setFresh] = useState(() => new Set());

  const { connected } = useStockLive({
    onLow: (alert) => {
      setData((items) => [...(items ?? []).filter((a) => String(a.variantId) !== String(alert.variantId)), alert].sort(byStock));
      setFresh((s) => new Set(s).add(String(alert.variantId)));
    },
    onUpdate: ({ variantId, stock }) => {
      setData((items) =>
        items
          ?.map((a) => (String(a.variantId) === String(variantId) ? { ...a, stock } : a))
          .filter((a) => a.stock <= a.stockMin)
          .sort(byStock),
      );
    },
  });

  return { items: data ?? [], loaded: data !== null, error, loading, reload, connected, fresh };
}
