import { useCallback, useState } from 'react';

const KEY = 'jf_mas_vendidos';
const MAX_KEPT = 30;

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

function save(map) {
  try {
    localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    /* sin almacenamiento (modo privado): la lista dura lo que la pestaña */
  }
}

/**
 * Productos más vendidos EN ESTE EQUIPO, para elegirlos de un toque en la
 * venta rápida (patrón "quick sale" de los puntos de venta).
 *
 * Se guarda en el navegador (localStorage), sin datos personales: id, nombre,
 * SKU, precio y unidades vendidas. Cada computadora tiene su propia lista y
 * se pierde si se borran los datos del navegador. Cuando exista el reporte de
 * más vendidos del servidor (incremento 6) se puede cambiar la fuente aquí.
 *
 *   const { top, record } = useFrequentProducts(6);
 *   record(product, quantity)   // después de cada venta
 */
export function useFrequentProducts(limit = 6) {
  const [map, setMap] = useState(load);

  const record = useCallback((product, quantity) => {
    setMap((current) => {
      const prev = current[product._id];
      const next = {
        ...current,
        [product._id]: {
          id: product._id,
          name: product.name,
          sku: product.sku,
          price: product.price,
          units: (prev?.units ?? 0) + quantity,
          lastAt: Date.now(),
        },
      };
      // Solo se guardan los más vendidos, para que no crezca sin fin.
      const kept = Object.values(next)
        .sort((a, b) => b.units - a.units || b.lastAt - a.lastAt)
        .slice(0, MAX_KEPT);
      const trimmed = Object.fromEntries(kept.map((p) => [p.id, p]));
      save(trimmed);
      return trimmed;
    });
  }, []);

  const top = Object.values(map)
    .sort((a, b) => b.units - a.units || b.lastAt - a.lastAt)
    .slice(0, limit);

  return { top, record };
}
