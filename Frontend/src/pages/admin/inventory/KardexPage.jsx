import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { getKardex } from '../../../api/movements.js';
import { useAuth } from '../../../hooks/useAuth.js';
import { useFetch } from '../../../hooks/useFetch.js';
import { useStockLive } from '../../../hooks/useStockLive.js';
import { formatDateTime } from '../../../utils/format.js';
import { REASON_LABELS, TYPE_LABELS, TYPE_TONES, formatStock, signedQuantity } from '../../../utils/movements.js';
import { ROLES } from '../../../utils/roles.js';
import Alert from '../../../components/Alert.jsx';
import Badge from '../../../components/Badge.jsx';
import Button from '../../../components/Button.jsx';
import EmptyState from '../../../components/EmptyState.jsx';
import Icon from '../../../components/Icon.jsx';
import Pagination from '../../../components/Pagination.jsx';
import Select from '../../../components/Select.jsx';
import Spinner from '../../../components/Spinner.jsx';
import MovementForm from './MovementForm.jsx';
import LiveIndicator from './components/LiveIndicator.jsx';
import SalePrice from './components/SalePrice.jsx';

const PAGE_SIZE = 50;

/**
 * /admin/kardex/:id (admin y vendedor): tabla cronológica de movimientos de
 * un producto con tipo, cantidad, stock resultante, usuario y referencia.
 * Se puede filtrar por variante (?variante=). Si llega un movimiento nuevo de
 * este producto (stock:updated), se vuelve a cargar.
 * El admin puede registrar desde aquí una entrada o un ajuste del producto.
 */
export default function KardexPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const isAdmin = user?.role === ROLES.ADMIN;
  const [params, setParams] = useSearchParams();
  const variantId = params.get('variante') ?? '';
  const page = Number(params.get('pagina')) || 1;
  const [form, setForm] = useState(null);
  const [notice, setNotice] = useState('');

  const update = (changes) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(changes)) {
          if (v === '' || (k === 'pagina' && v === 1)) next.delete(k);
          else next.set(k, String(v));
        }
        return next;
      },
      { replace: true },
    );

  const { data, error, loading, reload } = useFetch(
    (signal) => getKardex(id, { variantId, page, limit: PAGE_SIZE }, { signal }),
    [id, variantId, page],
  );

  // Orden cronológico: sin página elegida se abre la ÚLTIMA (los movimientos recientes).
  const pages = data?.pages;
  useEffect(() => {
    if (!params.get('pagina') && pages > 1) update({ pagina: pages });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages]);

  const { connected } = useStockLive({
    onUpdate: (u) => {
      if (String(u.productId) === String(id)) reload();
    },
  });

  if (loading && !data) return <Spinner label="Cargando kárdex…" />;
  if (error) {
    return (
      <div className="mx-auto max-w-3xl">
        <Alert>{error.status === 404 ? 'El producto no existe o fue eliminado.' : error.message}</Alert>
        <Link to="/admin/productos" className="mt-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline dark:text-brand-400">
          <Icon name="arrowLeft" className="h-4 w-4" />
          Volver a productos
        </Link>
      </div>
    );
  }

  const { product, items } = data;
  const low = product.stockMin > 0 && product.stock <= product.stockMin;

  return (
    <div className="mx-auto max-w-6xl animate-fade-in">
      <Link to="/admin/productos" className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline dark:text-brand-400">
        <Icon name="arrowLeft" className="h-4 w-4" />
        Productos
      </Link>

      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Kárdex · {product.name}</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {product.sku} · stock mínimo {product.stockMin}
          </p>
          <div className="mt-2">
            <LiveIndicator connected={connected} />
          </div>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon="chart" onClick={() => { setNotice(''); setForm('ajuste'); }}>Ajuste por conteo</Button>
            <Button icon="plus" onClick={() => { setNotice(''); setForm('entrada'); }}>Registrar entrada</Button>
          </div>
        )}
      </div>

      {notice && <Alert tone="success" className="mt-4">{notice}</Alert>}

      {/* Stock actual por variante */}
      <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <li className={`rounded-xl p-4 ring-1 ${low ? 'bg-amber-50 ring-amber-200 dark:bg-amber-950/40 dark:ring-amber-900' : 'bg-white ring-slate-200 dark:bg-slate-900 dark:ring-slate-800'}`}>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Stock total</p>
          <p className={`mt-1 text-2xl font-bold tabular-nums ${product.stock < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-slate-100'}`}>{formatStock(product.stock)}</p>
          {product.stock < 0 ? (
            <p className="text-xs font-semibold text-red-700 dark:text-red-300">Faltante: registra una entrada o un ajuste</p>
          ) : (
            low && <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">En o bajo el mínimo</p>
          )}
        </li>
        {product.variants.length > 1 &&
          product.variants.map((v) => (
            <li key={v._id} className="rounded-xl bg-white p-4 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
              <p className="truncate text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{v.label}</p>
              <p className={`mt-1 text-2xl font-bold tabular-nums ${v.stock < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-slate-100'}`}>{formatStock(v.stock)}</p>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">{v.sku}</p>
            </li>
          ))}
      </ul>

      {product.variants.length > 1 && (
        <div className="mt-6 max-w-xs">
          <Select
            label="Variante"
            placeholder="Todas las variantes"
            options={product.variants.map((v) => ({ value: String(v._id), label: `${v.label} (${v.sku})` }))}
            value={variantId}
            onChange={(e) => update({ variante: e.target.value, pagina: 1 })}
          />
        </div>
      )}

      <div className="mt-4">
        {items.length === 0 ? (
          <EmptyState icon="book" title="Sin movimientos" description="Este producto aún no tiene entradas, salidas ni ajustes." />
        ) : (
          <>
            <div className={`overflow-x-auto rounded-xl bg-white shadow-sm ring-1 ring-slate-200 transition-opacity duration-150 dark:bg-slate-900 dark:ring-slate-800 ${loading ? 'opacity-60' : ''}`}>
              <table className="w-full min-w-[860px] text-left text-sm">
                <caption className="sr-only">Movimientos en orden cronológico, del más antiguo al más reciente</caption>
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                  <tr>
                    <th scope="col" className="px-4 py-3">Fecha</th>
                    {product.variants.length > 1 && <th scope="col" className="px-4 py-3">Variante</th>}
                    <th scope="col" className="px-4 py-3">Movimiento</th>
                    <th scope="col" className="px-4 py-3 text-right">Entra</th>
                    <th scope="col" className="px-4 py-3 text-right">Sale</th>
                    <th scope="col" className="px-4 py-3 text-right">Saldo</th>
                    <th scope="col" className="px-4 py-3 text-right">Venta</th>
                    <th scope="col" className="px-4 py-3">Usuario</th>
                    <th scope="col" className="px-4 py-3">Referencia</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {items.map((m) => {
                    const qty = signedQuantity(m);
                    return (
                      <tr key={m._id}>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-600 dark:text-slate-400">{formatDateTime(m.createdAt)}</td>
                        {product.variants.length > 1 && <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{m.variant?.label}</td>}
                        <td className="px-4 py-3">
                          <Badge tone={TYPE_TONES[m.type]}>{TYPE_LABELS[m.type]}</Badge>
                          <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">{REASON_LABELS[m.reason] ?? m.reason}</span>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-green-700 dark:text-green-400">{qty > 0 ? qty : ''}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-red-600 dark:text-red-400">{qty < 0 ? Math.abs(qty) : ''}</td>
                        <td className={`px-4 py-3 text-right font-bold tabular-nums ${m.stockAfter < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-slate-100'}`}>{formatStock(m.stockAfter)}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums"><SalePrice movement={m} /></td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{m.user?.name ?? '—'}</td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{m.reference || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="mt-4">
              <Pagination page={data.page} pages={data.pages} total={data.total} onChange={(p) => update({ pagina: p })} />
            </div>
          </>
        )}
      </div>

      {form && (
        <MovementForm
          type={form}
          initialProduct={product}
          onClose={() => setForm(null)}
          onSaved={({ variant }) => {
            setForm(null);
            setNotice(`Movimiento registrado. Stock de ${variant.label}: ${variant.stock}.`);
            reload();
          }}
        />
      )}
    </div>
  );
}
