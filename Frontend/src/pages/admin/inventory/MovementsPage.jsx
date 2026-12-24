import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { listMovements } from '../../../api/movements.js';
import { useFetch } from '../../../hooks/useFetch.js';
import { useStockLive } from '../../../hooks/useStockLive.js';
import { formatDateTime } from '../../../utils/format.js';
import { REASON_LABELS, TYPE_LABELS, TYPE_TONES, formatSigned, formatStock, signedQuantity } from '../../../utils/movements.js';
import Alert from '../../../components/Alert.jsx';
import Badge from '../../../components/Badge.jsx';
import Button from '../../../components/Button.jsx';
import EmptyState from '../../../components/EmptyState.jsx';
import Input from '../../../components/Input.jsx';
import Pagination from '../../../components/Pagination.jsx';
import Select from '../../../components/Select.jsx';
import Spinner from '../../../components/Spinner.jsx';
import MovementForm from './MovementForm.jsx';
import LiveIndicator from './components/LiveIndicator.jsx';
import SalePrice from './components/SalePrice.jsx';

const PAGE_SIZE = 25;
const DONE = { entrada: 'Entrada registrada', salida: 'Salida registrada', ajuste: 'Ajuste registrado' };
const TYPE_OPTIONS = Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label }));

/**
 * /admin/inventario (solo admin): historial de movimientos y registro de
 * entradas (compras) y ajustes (conteo físico).
 * Filtros por tipo y fechas en la URL (?tipo=&desde=&hasta=&pagina=).
 * Con stock en vivo, si alguien registra un movimiento en otra pantalla (p. ej.
 * una venta) y estás en la primera página, la lista se actualiza sola.
 */
export default function MovementsPage() {
  const [params, setParams] = useSearchParams();
  const page = Number(params.get('pagina')) || 1;
  const type = params.get('tipo') ?? '';
  const from = params.get('desde') ?? '';
  const to = params.get('hasta') ?? '';

  const [form, setForm] = useState(null); // 'entrada' | 'ajuste' | null
  const [notice, setNotice] = useState('');

  const updateParams = (changes) => {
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
  };

  const { data, error, loading, reload } = useFetch(
    (signal) => listMovements({ page, limit: PAGE_SIZE, type, from, to }, { signal }),
    [page, type, from, to],
  );

  const { connected } = useStockLive({ onUpdate: () => page === 1 && reload() });

  const hasFilters = Boolean(type || from || to);

  return (
    <div className="mx-auto max-w-6xl animate-fade-in">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Inventario</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Entradas, salidas y ajustes. Cada fila guarda el stock con el que quedó la variante.</p>
          <div className="mt-2">
            <LiveIndicator connected={connected} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon="chart" onClick={() => { setNotice(''); setForm('ajuste'); }}>Ajuste por conteo</Button>
          <Button icon="plus" onClick={() => { setNotice(''); setForm('entrada'); }}>Registrar entrada</Button>
        </div>
      </div>

      {notice && <Alert tone="success" className="mt-4">{notice}</Alert>}

      <div className="mt-6 grid gap-3 sm:grid-cols-[180px_180px_180px_auto] sm:items-end">
        <Select label="Tipo" placeholder="Todos" options={TYPE_OPTIONS} value={type} onChange={(e) => updateParams({ tipo: e.target.value, pagina: 1 })} />
        <Input label="Desde" type="date" value={from} max={to || undefined} onChange={(e) => updateParams({ desde: e.target.value, pagina: 1 })} />
        <Input label="Hasta" type="date" value={to} min={from || undefined} onChange={(e) => updateParams({ hasta: e.target.value, pagina: 1 })} />
        {hasFilters && (
          <Button variant="ghost" onClick={() => updateParams({ tipo: '', desde: '', hasta: '', pagina: 1 })}>
            Quitar filtros
          </Button>
        )}
      </div>

      <div className="mt-4">
        {loading && !data ? (
          <Spinner label="Cargando movimientos…" />
        ) : error ? (
          <Alert>
            {error.message}{' '}
            <button type="button" className="font-semibold underline underline-offset-2" onClick={reload}>Reintentar</button>
          </Alert>
        ) : data.items.length === 0 ? (
          <EmptyState
            icon="chart"
            title={hasFilters ? 'Sin movimientos con esos filtros' : 'Aún no hay movimientos'}
            description={hasFilters ? 'Prueba con otras fechas o quita los filtros.' : 'Registra la primera entrada de mercadería para empezar el kárdex.'}
          />
        ) : (
          <>
            <MovementsTable items={data.items} loading={loading} />
            <div className="mt-4">
              <Pagination page={data.page} pages={data.pages} total={data.total} onChange={(p) => updateParams({ pagina: p })} />
            </div>
          </>
        )}
      </div>

      {form && (
        <MovementForm
          type={form}
          onClose={() => setForm(null)}
          onSaved={({ product, variant, movement }) => {
            setForm(null);
            const label = variant.label !== 'Única' ? ` (${variant.label})` : '';
            setNotice(
              `${DONE[movement.type]}: ${product.name}${label}, ${formatSigned(signedQuantity(movement))}. Stock actual: ${formatStock(variant.stock)}.`,
            );
            if (page === 1) reload();
            else updateParams({ pagina: 1 });
          }}
        />
      )}
    </div>
  );
}

function MovementsTable({ items, loading }) {
  return (
    <div className={`overflow-x-auto rounded-xl bg-white shadow-sm ring-1 ring-slate-200 transition-opacity duration-150 dark:bg-slate-900 dark:ring-slate-800 ${loading ? 'opacity-60' : ''}`} aria-busy={loading || undefined}>
      <table className="w-full min-w-[800px] text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
          <tr>
            <th scope="col" className="px-4 py-3">Fecha</th>
            <th scope="col" className="px-4 py-3">Producto</th>
            <th scope="col" className="px-4 py-3">Tipo</th>
            <th scope="col" className="px-4 py-3 text-right">Cantidad</th>
            <th scope="col" className="px-4 py-3 text-right">Stock final</th>
            <th scope="col" className="px-4 py-3 text-right">Venta</th>
            <th scope="col" className="hidden px-4 py-3 md:table-cell">Usuario</th>
            <th scope="col" className="hidden px-4 py-3 lg:table-cell">Referencia</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
          {items.map((m) => {
            const qty = signedQuantity(m);
            return (
              <tr key={m._id} className="transition-colors duration-150 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <td className="whitespace-nowrap px-4 py-3 text-slate-600 dark:text-slate-400">{formatDateTime(m.createdAt)}</td>
                <td className="px-4 py-3">
                  <Link to={`/admin/kardex/${m.product?._id}`} className="font-medium text-slate-900 hover:text-brand-700 hover:underline dark:text-slate-100 dark:hover:text-brand-300">
                    {m.product?.name ?? 'Producto eliminado'}
                  </Link>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {m.variant?.sku}
                    {m.variant?.label && m.variant.label !== 'Única' ? ` · ${m.variant.label}` : ''}
                  </p>
                </td>
                <td className="px-4 py-3">
                  <Badge tone={TYPE_TONES[m.type]}>{TYPE_LABELS[m.type]}</Badge>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{REASON_LABELS[m.reason] ?? m.reason}</p>
                </td>
                <td className={`px-4 py-3 text-right font-semibold tabular-nums ${qty > 0 ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                  {formatSigned(qty)}
                </td>
                <td className={`px-4 py-3 text-right tabular-nums ${m.stockAfter < 0 ? 'font-semibold text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-slate-100'}`}>{formatStock(m.stockAfter)}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums"><SalePrice movement={m} /></td>
                <td className="hidden px-4 py-3 text-slate-600 md:table-cell dark:text-slate-400">{m.user?.name ?? '—'}</td>
                <td className="hidden px-4 py-3 text-slate-600 lg:table-cell dark:text-slate-400">{m.reference || '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
