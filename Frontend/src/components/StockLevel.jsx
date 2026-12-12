import { formatStock } from '../utils/movements.js';

/** Estado del stock frente al mínimo. */
export function stockStatus(stock, stockMin) {
  if (stock < 0) return 'faltante';
  if (stock === 0) return 'agotado';
  if (stockMin > 0 && stock <= stockMin) return 'bajo';
  return 'ok';
}

const LOOK = {
  ok: { bar: 'bg-green-600 dark:bg-green-500', num: 'text-slate-900 dark:text-slate-100', label: 'normal' },
  bajo: { bar: 'bg-amber-500', num: 'text-amber-800 dark:text-amber-300', label: 'stock bajo' },
  agotado: { bar: 'bg-red-600', num: 'text-red-600 dark:text-red-400', label: 'agotado' },
  faltante: { bar: 'bg-red-600', num: 'text-red-600 dark:text-red-400', label: 'faltante' },
};

/**
 * Número de stock + barra de nivel frente al mínimo (la barra se llena al
 * doble del mínimo). Sin mínimo definido solo muestra el número.
 * El color nunca es la única señal: el número y el texto accesible dicen el estado.
 */
export default function StockLevel({ stock, stockMin = 0, className = '' }) {
  const status = stockStatus(stock, stockMin);
  const look = LOOK[status];
  const pct = stockMin > 0 ? Math.max(0, Math.min(1, stock / (stockMin * 2))) : null;
  const label = `${formatStock(stock)} unidades, ${look.label}${stockMin > 0 ? `, mínimo ${stockMin}` : ''}`;

  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <span className={`w-10 shrink-0 text-right font-semibold tabular-nums ${look.num}`}>{formatStock(stock)}</span>
      {pct !== null ? (
        <>
          <span role="img" aria-label={label} className="h-2 min-w-16 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
            <span className={`block h-full rounded-full transition-[width] duration-300 ${look.bar}`} style={{ width: `${Math.round(pct * 100)}%` }} />
          </span>
          <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">mín {stockMin}</span>
        </>
      ) : (
        <span className="sr-only">{label}</span>
      )}
    </div>
  );
}
