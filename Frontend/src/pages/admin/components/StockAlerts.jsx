import { Link } from 'react-router';
import { useStockAlerts } from '../../../hooks/useStockAlerts.js';
import Alert from '../../../components/Alert.jsx';
import Icon from '../../../components/Icon.jsx';
import Spinner from '../../../components/Spinner.jsx';
import LiveIndicator from '../inventory/components/LiveIndicator.jsx';

/**
 * Alertas de stock mínimo del panel (Arquitectura §5, evento stock:low).
 * La lista en vivo viene de useStockAlerts (también la usa la vista de stock).
 */
export default function StockAlerts() {
  const { items, loaded, error, loading, reload, connected, fresh } = useStockAlerts();
  const data = loaded ? items : null;

  return (
    <section aria-labelledby="alerts-title" className="mt-6 rounded-xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300">
          <Icon name="bell" className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="alerts-title" className="font-semibold text-slate-900 dark:text-slate-100">
            Alertas de stock mínimo{items.length > 0 && <span className="ml-1 text-amber-700 dark:text-amber-300">({items.length})</span>}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">Productos que llegaron a su stock mínimo y hay que reponer.</p>
        </div>
        <LiveIndicator connected={connected} />
      </div>

      {loading && !data ? (
        <div className="px-5 py-6"><Spinner label="Cargando alertas…" /></div>
      ) : error ? (
        <div className="px-5 py-4">
          <Alert>
            {error.message}{' '}
            <button type="button" className="font-semibold underline underline-offset-2" onClick={reload}>Reintentar</button>
          </Alert>
        </div>
      ) : items.length === 0 ? (
        <p className="flex items-center gap-2 px-5 py-5 text-sm text-green-700 dark:text-green-400">
          <Icon name="check" className="h-5 w-5" />
          Todo en orden: ningún producto está en su stock mínimo.
        </p>
      ) : (
        <ul aria-live="polite" className="divide-y divide-slate-200 dark:divide-slate-800">
          {items.map((a) => {
            const out = a.stock <= 0;
            const short = a.stock < 0;
            const isNew = fresh.has(String(a.variantId));
            return (
              <li key={a.variantId} className={`flex items-center gap-3 px-5 py-3 ${isNew ? 'animate-fade-in bg-amber-50/60 dark:bg-amber-950/30' : ''}`}>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                    {a.name}
                    {a.label && a.label !== 'Única' ? <span className="text-slate-500 dark:text-slate-400"> · {a.label}</span> : null}
                    {isNew && <span className="ml-2 rounded-full bg-amber-500 px-2 py-0.5 text-xs font-semibold text-white">Nueva</span>}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{a.sku} · mínimo {a.stockMin}</p>
                </div>
                <span className={`text-right text-sm font-semibold tabular-nums ${out ? 'text-red-600 dark:text-red-400' : 'text-amber-700 dark:text-amber-300'}`}>
                  {short ? `Faltan ${Math.abs(a.stock)} u.` : out ? 'Agotado' : `${a.stock} u.`}
                </span>
                <Link
                  to={`/admin/kardex/${a.productId}`}
                  aria-label={`Ver kárdex de ${a.name}`}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-sm font-semibold text-brand-700 hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-brand-950"
                >
                  Kárdex
                  <Icon name="chevronRight" className="h-4 w-4" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
