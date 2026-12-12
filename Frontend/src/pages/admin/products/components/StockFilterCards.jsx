const DOTS = {
  todos: 'bg-slate-400',
  bajo: 'bg-amber-500',
  agotado: 'bg-red-600',
  faltante: 'bg-red-600',
};
const NUMS = {
  todos: 'text-slate-900 dark:text-slate-100',
  bajo: 'text-amber-800 dark:text-amber-300',
  agotado: 'text-red-600 dark:text-red-400',
  faltante: 'text-red-600 dark:text-red-400',
};

/**
 * Tarjetas de resumen que también filtran (patrón "stock overview":
 * total, stock bajo, agotados, faltantes). Son botones con aria-pressed,
 * así el lector de pantalla anuncia cuál está activa.
 *
 * cards = [{ id, label, hint, count }]
 */
export default function StockFilterCards({ cards, value, onChange }) {
  return (
    <div role="group" aria-label="Filtrar por estado del stock" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map((c) => {
        const on = c.id === value;
        return (
          <button
            key={c.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(c.id)}
            className={`min-h-11 rounded-xl p-4 text-left transition-colors duration-150 ${
              on
                ? 'bg-brand-50 ring-2 ring-brand-600 dark:bg-brand-950 dark:ring-brand-400'
                : 'bg-white ring-1 ring-slate-200 hover:ring-brand-400 dark:bg-slate-900 dark:ring-slate-800 dark:hover:ring-brand-600'
            }`}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{c.label}</span>
              <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${DOTS[c.id]}`} />
            </span>
            <span className={`mt-1 block font-heading text-2xl font-bold tabular-nums ${NUMS[c.id]}`}>{c.count ?? '—'}</span>
            <span className="block text-xs text-slate-500 dark:text-slate-400">{c.hint}</span>
          </button>
        );
      })}
    </div>
  );
}
