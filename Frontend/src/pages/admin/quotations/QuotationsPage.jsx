import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { listQuotations } from '../../../api/quotations.js';
import { useDebounce } from '../../../hooks/useDebounce.js';
import { useFetch } from '../../../hooks/useFetch.js';
import { formatDateTime, formatUSD } from '../../../utils/format.js';
import { STATUS } from '../../../utils/quotations.js';
import Alert from '../../../components/Alert.jsx';
import Badge from '../../../components/Badge.jsx';
import EmptyState from '../../../components/EmptyState.jsx';
import Icon from '../../../components/Icon.jsx';
import Input from '../../../components/Input.jsx';
import Pagination from '../../../components/Pagination.jsx';
import Spinner from '../../../components/Spinner.jsx';

const PAGE_SIZE = 20;
const TABS = [{ id: '', label: 'Todas' }, ...Object.entries(STATUS).map(([id, s]) => ({ id, label: s.label }))];

/**
 * /admin/cotizaciones (admin y vendedor): lista de cotizaciones, las más
 * recientes primero. Filtro por estado y búsqueda por código, cliente o
 * teléfono, guardados en la URL (?estado=&q=&pagina=).
 */
export default function QuotationsPage() {
  const [params, setParams] = useSearchParams();
  const status = params.get('estado') ?? '';
  const page = Number(params.get('pagina')) || 1;
  const [search, setSearch] = useState(params.get('q') ?? '');
  const q = useDebounce(search.trim(), 300);
  const location = useLocation();
  const notice = location.state?.notice ?? '';

  const update = (changes) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(changes)) {
          if (v === '' || v === undefined || (k === 'pagina' && v === 1)) next.delete(k);
          else next.set(k, String(v));
        }
        return next;
      },
      { replace: true },
    );

  useEffect(() => {
    if ((params.get('q') ?? '') !== q) update({ q, pagina: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const { data, error, loading, reload } = useFetch(
    (signal) => listQuotations({ page, limit: PAGE_SIZE, status, q: params.get('q') ?? '' }, { signal }),
    [page, status, params.get('q')],
  );

  const filtering = Boolean(status || params.get('q'));

  return (
    <div className="mx-auto max-w-6xl animate-fade-in">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Cotizaciones</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Presupuestos para clientes: arma la lista, envíala por WhatsApp y conviértela en venta.</p>
        </div>
        <Link
          to="/admin/cotizaciones/nueva"
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-brand-800"
        >
          <Icon name="plus" className="h-5 w-5" strokeWidth={2} />
          Nueva cotización
        </Link>
      </div>

      {notice && <Alert tone="success" className="mt-4">{notice}</Alert>}

      <div className="mt-6 flex flex-wrap items-end justify-between gap-3">
        <div role="group" aria-label="Filtrar por estado" className="flex flex-wrap gap-2">
          {TABS.map((t) => {
            const on = t.id === status;
            return (
              <button
                key={t.id || 'todas'}
                type="button"
                aria-pressed={on}
                onClick={() => update({ estado: t.id, pagina: 1 })}
                className={`min-h-10 rounded-full px-4 text-sm font-semibold ring-1 transition-colors duration-150 ${
                  on
                    ? 'bg-brand-700 text-white ring-brand-700'
                    : 'bg-white text-slate-700 ring-slate-300 hover:ring-brand-500 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
        <Input
          label="Buscar"
          type="search"
          placeholder="Código, cliente o teléfono"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full sm:w-72"
        />
      </div>

      <div className="mt-4">
        {loading && !data ? (
          <Spinner label="Cargando cotizaciones…" />
        ) : error ? (
          <Alert>
            {error.message}{' '}
            <button type="button" className="font-semibold underline underline-offset-2" onClick={reload}>Reintentar</button>
          </Alert>
        ) : data.items.length === 0 ? (
          <EmptyState
            icon="chat"
            title={filtering ? 'Sin cotizaciones con esos filtros' : 'Aún no hay cotizaciones'}
            description={filtering ? 'Prueba con otro estado o búsqueda.' : 'Crea la primera cuando un cliente te pida su lista de útiles.'}
          />
        ) : (
          <>
            <div className={`overflow-x-auto rounded-xl bg-white shadow-sm ring-1 ring-slate-200 transition-opacity duration-150 dark:bg-slate-900 dark:ring-slate-800 ${loading ? 'opacity-60' : ''}`}>
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                  <tr>
                    <th scope="col" className="px-4 py-3">Código</th>
                    <th scope="col" className="px-4 py-3">Cliente</th>
                    <th scope="col" className="px-4 py-3 text-right">Ítems</th>
                    <th scope="col" className="px-4 py-3 text-right">Total</th>
                    <th scope="col" className="px-4 py-3">Estado</th>
                    <th scope="col" className="hidden px-4 py-3 md:table-cell">Fecha</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {data.items.map((c) => (
                    <tr key={c._id} className="transition-colors duration-150 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="px-4 py-3">
                        <Link to={`/admin/cotizaciones/${c._id}`} className="font-mono font-semibold text-brand-700 hover:underline dark:text-brand-300">{c.code}</Link>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{c.customer.name}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{c.customer.phone}</p>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300">{c.items.reduce((n, i) => n + i.quantity, 0)}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900 dark:text-slate-100">{formatUSD(c.total)}</td>
                      <td className="px-4 py-3"><Badge tone={STATUS[c.status]?.tone}>{STATUS[c.status]?.label ?? c.status}</Badge></td>
                      <td className="hidden whitespace-nowrap px-4 py-3 text-slate-600 md:table-cell dark:text-slate-400">{formatDateTime(c.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4">
              <Pagination page={data.page} pages={data.pages} total={data.total} onChange={(p) => update({ pagina: p })} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
