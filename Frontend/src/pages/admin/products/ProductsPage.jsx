import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { listCategories } from '../../../api/categories.js';
import { deleteProduct, listProducts } from '../../../api/products.js';
import { useAuth } from '../../../hooks/useAuth.js';
import { useDebounce } from '../../../hooks/useDebounce.js';
import { useFetch } from '../../../hooks/useFetch.js';
import { applyStockUpdate, useStockLive } from '../../../hooks/useStockLive.js';
import { alertStatus, useStockAlerts } from '../../../hooks/useStockAlerts.js';
import { formatUSD } from '../../../utils/format.js';
import { formatStock } from '../../../utils/movements.js';
import { ROLES } from '../../../utils/roles.js';
import Alert from '../../../components/Alert.jsx';
import Badge from '../../../components/Badge.jsx';
import Button from '../../../components/Button.jsx';
import EmptyState from '../../../components/EmptyState.jsx';
import Icon from '../../../components/Icon.jsx';
import Input from '../../../components/Input.jsx';
import Modal from '../../../components/Modal.jsx';
import Pagination from '../../../components/Pagination.jsx';
import Select from '../../../components/Select.jsx';
import Spinner from '../../../components/Spinner.jsx';
import StockLevel, { stockStatus } from '../../../components/StockLevel.jsx';
import StockFilterCards from './components/StockFilterCards.jsx';

const PAGE_SIZE = 20;
const STATUS_OPTIONS = [
  { value: 'true', label: 'Activos' },
  { value: 'false', label: 'Inactivos' },
];

const STATUS_TEXT = { bajo: 'Stock bajo', agotado: 'Agotado', faltante: 'Faltante' };
const STATUS_TONE = { bajo: 'text-amber-800 dark:text-amber-300', agotado: 'text-red-600 dark:text-red-400', faltante: 'text-red-600 dark:text-red-400' };

/** Stock con barra de nivel y, si no está normal, el estado en palabras (el color no es la única señal). */
function StockCell({ stock, stockMin }) {
  const status = stockStatus(stock, stockMin);
  return (
    <div className="min-w-40">
      <StockLevel stock={stock} stockMin={stockMin} />
      {status !== 'ok' && <p className={`mt-0.5 text-right text-xs font-semibold ${STATUS_TONE[status]}`}>{STATUS_TEXT[status]}</p>}
    </div>
  );
}

/** Etiqueta de stock: Faltante (negativo), Agotado, Stock bajo (≤ mínimo) o la cantidad. */
export function StockBadge({ stock, stockMin }) {
  if (stock < 0) return <Badge tone="danger">{formatStock(stock)} · faltante</Badge>;
  if (stock === 0) return <Badge tone="danger">Agotado</Badge>;
  if (stockMin > 0 && stock <= stockMin) return <Badge tone="warning">{stock} · bajo</Badge>;
  return <span className="tabular-nums text-slate-700 dark:text-slate-300">{stock}</span>;
}

/**
 * /admin/productos — listado interno con stock y costo.
 * Admin: crea, edita y elimina. Vendedor: solo consulta.
 * Los filtros viven en la URL (?q=&categoria=&estado=&pagina=&stock=) para
 * poder volver atrás o compartir el enlace.
 *
 * Tarjetas de resumen (patrón "stock overview"): Productos / Stock bajo /
 * Agotados / Faltantes. Las tres últimas cuentan VARIANTES en o bajo su
 * mínimo (GET /api/products/alerts, en vivo) y, al tocarlas, la tabla
 * muestra solo esas variantes.
 */
export default function ProductsPage() {
  const { user } = useAuth();
  const isAdmin = user.role === ROLES.ADMIN;
  const [params, setParams] = useSearchParams();
  const page = Number(params.get('pagina')) || 1;
  const categoryId = params.get('categoria') ?? '';
  const active = params.get('estado') ?? '';
  const stockFilter = params.get('stock') ?? 'todos';

  const [search, setSearch] = useState(params.get('q') ?? '');
  const q = useDebounce(search.trim(), 300);

  const [toDelete, setToDelete] = useState(null);
  // Mensaje que deja el formulario al volver ("Producto … creado").
  const location = useLocation();
  const [notice, setNotice] = useState(location.state?.notice ?? '');

  const updateParams = (changes) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(changes)) {
          if (v === '' || v === undefined || v === null || (k === 'pagina' && v === 1)) next.delete(k);
          else next.set(k, String(v));
        }
        return next;
      },
      { replace: true },
    );
  };

  // La búsqueda (ya con espera) se refleja en la URL y vuelve a la página 1.
  useEffect(() => {
    if ((params.get('q') ?? '') !== q) updateParams({ q, pagina: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const { data: categories } = useFetch((signal) => listCategories({ signal }), []);
  const { data, error, loading, reload, setData } = useFetch(
    (signal) => listProducts({ page, limit: PAGE_SIZE, q: params.get('q') ?? '', categoryId, active }, { signal }),
    [page, params.get('q'), categoryId, active],
  );

  // Stock en vivo: una venta o entrada en otra pantalla cambia el stock aquí sin recargar.
  useStockLive({
    onUpdate: (u) => setData((d) => (d ? { ...d, items: d.items.map((p) => applyStockUpdate(p, u)) } : d)),
  });

  const alerts = useStockAlerts();
  const countOf = (st) => (alerts.loaded ? alerts.items.filter((a) => alertStatus(a.stock) === st).length : null);
  const cards = [
    { id: 'todos', label: 'Productos', hint: 'en esta lista', count: data?.total ?? null },
    { id: 'bajo', label: 'Stock bajo', hint: 'variantes en o bajo el mínimo', count: countOf('bajo') },
    { id: 'agotado', label: 'Agotados', hint: 'variantes en 0', count: countOf('agotado') },
    { id: 'faltante', label: 'Faltantes', hint: 'vendidas sin stock', count: countOf('faltante') },
  ];
  const term = (params.get('q') ?? '').toLowerCase();
  const filteredAlerts = alerts.items.filter(
    (a) => alertStatus(a.stock) === stockFilter && (!term || a.name.toLowerCase().includes(term) || a.sku.toLowerCase().includes(term)),
  );

  const categoryOptions = (categories ?? []).map((c) => ({ value: c._id, label: c.name }));
  const hasFilters = Boolean(params.get('q') || categoryId || active);

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Productos</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {isAdmin ? 'Productos, variantes y precios del catálogo.' : 'Consulta de productos, precios y stock.'}
          </p>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap gap-2">
          <Link
            to="/admin/productos/importar"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm ring-1 ring-inset ring-slate-300 transition-colors duration-150 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700 dark:hover:bg-slate-800"
          >
            <Icon name="upload" className="h-5 w-5" />
            Importar CSV
          </Link>
          <Link
            to="/admin/productos/nuevo"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-brand-800"
          >
            <Icon name="plus" className="h-5 w-5" strokeWidth={2} />
            Nuevo producto
          </Link>
          </div>
        )}
      </div>

      {notice && <Alert tone={location.state?.noticeTone ?? 'success'} className="mt-4">{notice}</Alert>}

      <div className="mt-6">
        <StockFilterCards cards={cards} value={stockFilter} onChange={(id) => updateParams({ stock: id === 'todos' ? '' : id, pagina: 1 })} />
      </div>

      <div className={`mt-4 grid gap-3 ${stockFilter === 'todos' ? 'sm:grid-cols-[1fr_200px_160px]' : 'sm:grid-cols-[minmax(0,420px)]'}`}>
        <Input
          label="Buscar"
          type="search"
          placeholder="Nombre o SKU"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {stockFilter === 'todos' && (
        <>
        <Select
          label="Categoría"
          placeholder="Todas"
          options={categoryOptions}
          value={categoryId}
          onChange={(e) => updateParams({ categoria: e.target.value, pagina: 1 })}
        />
        <Select
          label="Estado"
          placeholder="Todos"
          options={STATUS_OPTIONS}
          value={active}
          onChange={(e) => updateParams({ estado: e.target.value, pagina: 1 })}
        />
        </>
        )}
      </div>

      <div className="mt-4">
        {stockFilter !== 'todos' ? (
          <AlertVariantsTable items={filteredAlerts} loaded={alerts.loaded} error={alerts.error} reload={alerts.reload} filter={stockFilter} />
        ) : loading && !data ? (
          <Spinner label="Cargando productos…" />
        ) : error ? (
          <Alert>
            {error.message}{' '}
            <button type="button" className="font-semibold underline underline-offset-2" onClick={reload}>Reintentar</button>
          </Alert>
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={hasFilters ? 'search' : 'box'}
            title={hasFilters ? 'Sin resultados' : 'Aún no hay productos'}
            description={hasFilters ? 'Prueba con otra búsqueda o quita los filtros.' : isAdmin ? 'Crea el primer producto del catálogo.' : undefined}
          />
        ) : (
          <>
            <div className={`overflow-x-auto rounded-xl bg-white shadow-sm ring-1 ring-slate-200 transition-opacity duration-150 dark:bg-slate-900 dark:ring-slate-800 ${loading ? 'opacity-60' : ''}`} aria-busy={loading || undefined}>
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                  <tr>
                    <th scope="col" className="px-4 py-3">Producto</th>
                    <th scope="col" className="hidden px-4 py-3 md:table-cell">Categoría</th>
                    <th scope="col" className="px-4 py-3 text-right">Precio</th>
                    <th scope="col" className="hidden px-4 py-3 text-right lg:table-cell">Costo</th>
                    <th scope="col" className="px-4 py-3">Stock</th>
                    <th scope="col" className="px-4 py-3">Estado</th>
                    <th scope="col" className="px-4 py-3"><span className="sr-only">Acciones</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {data.items.map((p) => (
                    <tr key={p._id} className="transition-colors duration-150 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
                          {p.imageUrl ? (
                            <img src={p.imageUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                          ) : (
                            <Icon name="box" className="h-5 w-5 text-slate-400 dark:text-slate-500" />
                          )}
                        </span>
                        <div className="min-w-[10rem]">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {isAdmin ? (
                            <Link to={`/admin/productos/${p._id}`} className="hover:text-brand-700 hover:underline dark:hover:text-brand-300">{p.name}</Link>
                          ) : (
                            p.name
                          )}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {p.sku} · {p.variants.length} variante{p.variants.length === 1 ? '' : 's'}
                          {p.tags?.includes('nuevo') && <Badge tone="brand" className="ml-2">Nuevo</Badge>}
                          {p.tags?.includes('oferta') && <Badge tone="warning" className="ml-2">Oferta</Badge>}
                        </p>
                        </div>
                        </div>
                      </td>
                      <td className="hidden px-4 py-3 text-slate-600 md:table-cell dark:text-slate-400">{p.category?.name ?? '—'}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-900 dark:text-slate-100">{formatUSD(p.price)}</td>
                      <td className="hidden px-4 py-3 text-right tabular-nums text-slate-500 lg:table-cell dark:text-slate-400">{formatUSD(p.cost)}</td>
                      <td className="px-4 py-3"><StockCell stock={p.stock} stockMin={p.stockMin} /></td>
                      <td className="px-4 py-3">{p.active ? <Badge tone="success">Activo</Badge> : <Badge>Inactivo</Badge>}</td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <Link
                            to={`/admin/kardex/${p._id}`}
                            aria-label={`Kárdex de ${p.name}`}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-slate-600 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <Icon name="book" className="h-4 w-4" />
                            Kárdex
                          </Link>
                          {isAdmin && (
                          <>
                            <Link
                              to={`/admin/productos/${p._id}`}
                              aria-label={`Editar ${p.name}`}
                              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-slate-600 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                            >
                              <Icon name="pencil" className="h-4 w-4" />
                              Editar
                            </Link>
                            <Button variant="ghost" size="sm" icon="trash" className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40 dark:hover:text-red-300" aria-label={`Eliminar ${p.name}`} onClick={() => { setNotice(''); setToDelete(p); }}>
                              Eliminar
                            </Button>
                          </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4">
              <Pagination page={data.page} pages={data.pages} total={data.total} onChange={(p) => updateParams({ pagina: p })} />
            </div>
          </>
        )}
      </div>

      {toDelete && (
        <DeleteProductModal
          product={toDelete}
          onClose={() => setToDelete(null)}
          onDeleted={() => {
            setNotice(`Producto “${toDelete.name}” eliminado.`);
            setToDelete(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

const EMPTY_TEXT = {
  bajo: 'Ninguna variante está en su stock mínimo.',
  agotado: 'Ninguna variante está agotada.',
  faltante: 'No hay faltantes: nada se vendió sin stock.',
};

/** Variantes del filtro de stock (de /api/products/alerts, en vivo). */
function AlertVariantsTable({ items, loaded, error, reload, filter }) {
  if (error) {
    return (
      <Alert>
        {error.message}{' '}
        <button type="button" className="font-semibold underline underline-offset-2" onClick={reload}>Reintentar</button>
      </Alert>
    );
  }
  if (!loaded) return <Spinner label="Cargando stock…" />;
  if (items.length === 0) return <EmptyState icon="check" title="Todo en orden" description={EMPTY_TEXT[filter]} />;
  return (
    <>
      <div className="overflow-x-auto rounded-xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
            <tr>
              <th scope="col" className="px-4 py-3">Producto · variante</th>
              <th scope="col" className="px-4 py-3">Nivel de stock</th>
              <th scope="col" className="px-4 py-3"><span className="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {items.map((a) => (
              <tr key={a.variantId} className="transition-colors duration-150 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <td className="px-4 py-3">
                  <p className="font-medium text-slate-900 dark:text-slate-100">
                    {a.name}
                    {a.label && a.label !== 'Única' ? <span className="text-slate-500 dark:text-slate-400"> · {a.label}</span> : null}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{a.sku}</p>
                </td>
                <td className="px-4 py-3"><StockCell stock={a.stock} stockMin={a.stockMin} /></td>
                <td className="px-4 py-3 text-right">
                  <Link
                    to={`/admin/kardex/${a.productId}`}
                    aria-label={`Kárdex de ${a.name}`}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-slate-600 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                  >
                    <Icon name="book" className="h-4 w-4" />
                    Kárdex
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
        {items.length} variante{items.length === 1 ? '' : 's'}. Solo cuentan las que tienen stock mínimo definido.
      </p>
    </>
  );
}

function DeleteProductModal({ product, onClose, onDeleted }) {
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const confirm = async () => {
    setDeleting(true);
    setError('');
    try {
      await deleteProduct(product._id);
      onDeleted();
    } catch (err) {
      setError(err.message);
      setDeleting(false);
    }
  };

  return (
    <Modal
      open
      size="sm"
      title="Eliminar producto"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button variant="danger" onClick={confirm} loading={deleting}>Eliminar</Button>
        </>
      }
    >
      {error && <Alert className="mb-3">{error}</Alert>}
      <p className="text-sm text-slate-700 dark:text-slate-300">
        ¿Eliminar <strong>{product.name}</strong> ({product.sku})? Esta acción no se puede deshacer.
      </p>
      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
        Si el producto tiene stock o movimientos no se podrá eliminar; en ese caso desactívalo para ocultarlo del catálogo.
      </p>
    </Modal>
  );
}
