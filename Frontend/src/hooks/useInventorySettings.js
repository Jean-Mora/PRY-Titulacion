import { useEffect, useState } from 'react';
import { getInventorySettings } from '../api/movements.js';

// Se pide una sola vez por carga de la app: es una configuración del servidor que casi no cambia.
let cached = null;

/**
 * { allowNegativeStock, loaded }.
 * Mientras carga, o si la petición falla, se asume false: se bloquea la venta
 * sin stock, que es lo más seguro (el backend decide de todas formas).
 */
export function useInventorySettings() {
  const [settings, setSettings] = useState(() => cached ?? { allowNegativeStock: false, loaded: false });

  useEffect(() => {
    if (cached) return undefined;
    const controller = new AbortController();
    getInventorySettings({ signal: controller.signal })
      .then((data) => {
        cached = { allowNegativeStock: Boolean(data?.allowNegativeStock), loaded: true };
        setSettings(cached);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setSettings({ allowNegativeStock: false, loaded: true });
      });
    return () => controller.abort();
  }, []);

  return settings;
}

/** Solo para pruebas: olvida la configuración guardada. */
export function resetInventorySettingsCache() {
  cached = null;
}
