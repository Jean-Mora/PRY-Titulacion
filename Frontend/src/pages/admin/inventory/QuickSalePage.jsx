import { useState } from 'react';
import { Link } from 'react-router';
import { createMovement } from '../../../api/movements.js';
import { getProduct } from '../../../api/products.js';
import { useFrequentProducts } from '../../../hooks/useFrequentProducts.js';
import { applyStockUpdate, useStockLive } from '../../../hooks/useStockLive.js';
import { useInventorySettings } from '../../../hooks/useInventorySettings.js';
import { formatStock } from '../../../utils/movements.js';
import { formatUSD, formatDateTime } from '../../../utils/format.js';
import Alert from '../../../components/Alert.jsx';
import Button from '../../../components/Button.jsx';
import Icon from '../../../components/Icon.jsx';
import ProductPicker from './components/ProductPicker.jsx';
import LiveIndicator from './components/LiveIndicator.jsx';

/**
 * /admin/venta — venta rápida de mostrador (admin y vendedor).
 * Buscar por nombre o SKU → elegir variante y cantidad → confirmar.
 * Registra una salida por venta; el stock se actualiza al instante en todas
 * las pantallas por Socket.io (stock:updated).
 *
 * Si el servidor permite stock negativo (GET /api/movements/settings), la
 * venta NO se bloquea por falta de stock: se avisa que quedará en negativo y
 * se registra igual. Si no lo permite, se limita la cantidad al stock.
 */
export default function QuickSalePage() {
  const [product, setProduct] = useState(null);
  const [variantId, setVariantId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [sales, setSales] = useState([]); // ventas de esta sesión de mostrador
  const [opening, setOpening] = useState(''); // id del más vendido que se está abriendo
  const { top, record } = useFrequentProducts(6);

  const { connected } = useStockLive({
    onUpdate: (u) => setProduct((p) => applyStockUpdate(p, u)),
  });

  const { allowNegativeStock } = useInventorySettings();
  const variant = product?.variants.find((v) => String(v._id) === String(variantId));
  const max = variant?.stock ?? 0;
  // Con stock negativo permitido no hay tope; si no, el tope es el stock.
  const limited = !allowNegativeStock;
  const shortBy = variant && quantity > max ? quantity - Math.max(max, 0) : 0;

  const select = (p, matchedVariantId) => {
    setError('');
    setProduct(p);
    const inStock = p.variants.filter((v) => v.stock > 0);
    // Variante por SKU escaneado; si no, la única. Si se bloquea sin stock, también la única con stock.
    const preset =
      matchedVariantId ??
      (p.variants.length === 1 ? p.variants[0]._id : !allowNegativeStock && inStock.length === 1 ? inStock[0]._id : '');
    setVariantId(preset ? String(preset) : '');
    setQuantity(1);
  };

  const clear = () => {
    setProduct(null);
    setVariantId('');
    setQuantity(1);
    setError('');
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!variant) return setError('Elige la variante.');
    if (!Number.isInteger(quantity) || quantity < 1) return setError('La cantidad debe ser un número entero mayor que 0.');
    if (limited && quantity > max) {
      return setError(`Solo hay ${Math.max(max, 0)} unidad${max === 1 ? '' : 'es'} de ${variant.label}.`);
    }

    setSaving(true);
    setError('');
    try {
      const res = await createMovement({ type: 'salida', productId: product._id, variantId: variant._id, quantity });
      record(product, quantity);
      setSales((list) => [
        {
          id: res.movement._id,
          name: res.product.name,
          label: res.variant.label,
          quantity,
          total: quantity * product.price,
          stockAfter: res.variant.stock,
          at: res.movement.createdAt,
        },
        ...list,
      ].slice(0, 20));
      clear();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const lastSale = sales[0];

  // Un toque en un "más vendido": se trae el producto actualizado (variantes y stock).
  const openFrequent = async (id) => {
    setOpening(id);
    setError('');
    try {
      select(await getProduct(id));
    } catch (err) {
      setError(err.status === 404 ? 'Ese producto ya no existe.' : err.message);
    } finally {
      setOpening('');
    }
  };

  return (
    <div className="mx-auto max-w-5xl animate-fade-in">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Venta rápida</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Busca el producto, elige la variante y la cantidad, y confirma. El stock se descuenta al instante.</p>
        </div>
        <LiveIndicator connected={connected} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
        <section aria-label="Nueva venta" className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
          {lastSale && !product && (
            <Alert tone="success" className="mb-4">
              Venta registrada: {lastSale.quantity} × {lastSale.name}
              {lastSale.label !== 'Única' ? ` (${lastSale.label})` : ''}. Quedan {formatStock(lastSale.stockAfter)}
              {lastSale.stockAfter < 0 ? ' (faltante: regístralo con una entrada)' : ''}.
            </Alert>
          )}

          {!product ? (
            <div className="space-y-5">
              <ProductPicker onSelect={select} autoFocus />
              {error && <Alert>{error}</Alert>}
              <section aria-labelledby="top-title">
                <h2 id="top-title" className="mb-2 font-sans text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Más vendidos en este equipo
                </h2>
                {top.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-300 px-4 py-3 text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
                    Aquí aparecerán los productos que más vendas, para elegirlos de un toque.
                  </p>
                ) : (
                  <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {top.map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => openFrequent(p.id)}
                          disabled={Boolean(opening)}
                          aria-busy={opening === p.id || undefined}
                          className="flex h-full min-h-14 w-full flex-col items-start justify-center rounded-lg px-3 py-2 text-left ring-1 ring-slate-300 transition-colors duration-150 hover:bg-brand-50 hover:ring-brand-500 disabled:opacity-60 dark:ring-slate-700 dark:hover:bg-brand-950"
                        >
                          <span className="line-clamp-2 text-sm font-semibold text-slate-900 dark:text-slate-100">{p.name}</span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {formatUSD(p.price)} · {p.units} vendido{p.units === 1 ? '' : 's'}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          ) : (
            <form noValidate onSubmit={submit} className="space-y-5">
              <div className="flex items-start gap-4">
                <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-800">
                  {product.imageUrl ? <img src={product.imageUrl} alt="" className="h-full w-full object-cover" /> : <Icon name="box" className="h-7 w-7 text-slate-400" />}
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{product.name}</h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {product.sku} · {formatUSD(product.price)} c/u
                  </p>
                </div>
                <Button variant="ghost" size="sm" icon="close" onClick={clear}>
                  Cambiar
                </Button>
              </div>

              <fieldset>
                <legend className="mb-2 text-sm font-medium text-slate-700 dark:text-slate-300">Variante</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {product.variants.map((v) => {
                    const selected = String(v._id) === String(variantId);
                    const empty = v.stock <= 0;
                    const out = empty && limited; // solo se bloquea si no se permite stock negativo
                    return (
                      <label
                        key={v._id}
                        className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-lg px-3 ring-1 transition-colors duration-150 ${
                          selected
                            ? 'bg-brand-50 ring-2 ring-brand-600 dark:bg-brand-950 dark:ring-brand-400'
                            : 'ring-slate-300 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800'
                        } ${out ? 'cursor-not-allowed opacity-60' : ''}`}
                      >
                        <input
                          type="radio"
                          name="variant"
                          value={v._id}
                          checked={selected}
                          disabled={out}
                          onChange={() => {
                            setVariantId(String(v._id));
                            setQuantity((q) => (limited ? Math.min(Math.max(q, 1), v.stock) : Math.max(q, 1)));
                          }}
                          className="h-4 w-4 accent-brand-700"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium text-slate-900 dark:text-slate-100">{v.label}</span>
                          <span className="block text-xs text-slate-500 dark:text-slate-400">{v.sku}</span>
                        </span>
                        <span className={`text-sm tabular-nums ${empty ? 'font-semibold text-red-600 dark:text-red-400' : 'text-slate-600 dark:text-slate-300'}`}>
                          {v.stock === 0 ? 'Agotado' : `${formatStock(v.stock)} u.`}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div>
                <label htmlFor="sale-qty" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Cantidad
                </label>
                <div className="flex items-center gap-2">
                  <Button variant="secondary" aria-label="Restar 1" disabled={quantity <= 1} onClick={() => setQuantity((q) => Math.max(1, q - 1))}>
                    −
                  </Button>
                  <input
                    id="sale-qty"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    max={limited && max > 0 ? max : undefined}
                    step="1"
                    value={quantity}
                    onChange={(e) => setQuantity(Number.parseInt(e.target.value, 10) || 0)}
                    className="h-11 w-24 rounded-lg border border-slate-300 bg-white text-center text-lg font-semibold tabular-nums text-slate-900 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <Button variant="secondary" aria-label="Sumar 1" disabled={!variant || (limited && quantity >= max)} onClick={() => setQuantity((q) => q + 1)}>
                    +
                  </Button>
                  {variant && <span className="text-sm text-slate-500 dark:text-slate-400">de {formatStock(max)} disponibles</span>}
                </div>
              </div>

              {!limited && shortBy > 0 && (
                <p role="status" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                  <Icon name="warning" className="mt-0.5 h-4 w-4" strokeWidth={2} />
                  <span>
                    Stock insuficiente: faltan {shortBy} u. La venta se registra igual y el stock de {variant.label} quedará en{' '}
                    <strong className="tabular-nums">{formatStock(max - quantity)}</strong>. Corrígelo luego con una entrada o un ajuste.
                  </span>
                </p>
              )}

              {error && <Alert>{error}</Alert>}

              <div className="flex flex-col gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Total: <span className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">{formatUSD((quantity || 0) * product.price)}</span>
                </p>
                <Button type="submit" size="lg" icon="check" loading={saving} disabled={!variant || (limited && max <= 0)}>
                  Registrar venta
                </Button>
              </div>
            </form>
          )}
        </section>

        <aside aria-labelledby="ventas-title" className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
          <h2 id="ventas-title" className="border-b border-slate-200 px-5 py-3 font-semibold text-slate-900 dark:border-slate-800 dark:text-slate-100">
            Ventas de este turno
          </h2>
          {sales.length === 0 ? (
            <p className="px-5 py-6 text-sm text-slate-500 dark:text-slate-400">Aún no registras ventas en esta pantalla.</p>
          ) : (
            <>
              <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                {sales.map((s) => (
                  <li key={s.id} className="px-5 py-3 text-sm">
                    <p className="font-medium text-slate-900 dark:text-slate-100">
                      {s.quantity} × {s.name}
                    </p>
                    <p className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>
                        {s.label !== 'Única' ? `${s.label} · ` : ''}
                        {formatDateTime(s.at)}
                      </span>
                      <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-300">{formatUSD(s.total)}</span>
                    </p>
                  </li>
                ))}
              </ul>
              <p className="flex justify-between border-t border-slate-200 px-5 py-3 text-sm font-semibold text-slate-900 dark:border-slate-800 dark:text-slate-100">
                <span>Total del turno</span>
                <span className="tabular-nums">{formatUSD(sales.reduce((sum, s) => sum + s.total, 0))}</span>
              </p>
            </>
          )}
          <p className="border-t border-slate-200 px-5 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            Esta lista se borra al salir de la pantalla. El registro completo está en el{' '}
            <Link to="/admin/inventario" className="font-semibold text-brand-700 hover:underline dark:text-brand-400">historial de movimientos</Link>.
          </p>
        </aside>
      </div>
    </div>
  );
}
