import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { createQuotation, getQuotation, updateQuotation } from '../../../api/quotations.js';
import { fieldErrors } from '../../../utils/apiErrors.js';
import { formatDateTime, formatUSD } from '../../../utils/format.js';
import { formatStock } from '../../../utils/movements.js';
import { STATUS, isFinal, itemName, quotationMessage, quotationTotal, toWhatsAppNumber } from '../../../utils/quotations.js';
import { whatsappLink } from '../../../utils/whatsapp.js';
import Alert from '../../../components/Alert.jsx';
import Badge from '../../../components/Badge.jsx';
import Button from '../../../components/Button.jsx';
import Icon from '../../../components/Icon.jsx';
import Input from '../../../components/Input.jsx';
import Spinner from '../../../components/Spinner.jsx';
import ProductPicker from '../inventory/components/ProductPicker.jsx';
import StatusControl, { StatusSteps } from './StatusControl.jsx';

let nextKey = 0;
const keyOf = () => `r${(nextKey += 1)}`;

/** Ítems del backend → filas editables (precio acordado y stock que trae el detalle). */
const toRows = (items) =>
  items.map((i) => ({
    key: keyOf(),
    productId: i.productId,
    variantId: String(i.variantId),
    name: i.name,
    label: i.label,
    sku: i.sku,
    price: i.price,
    quantity: i.quantity,
    stock: i.stock ?? null,
    variants: null, // la variante de un ítem guardado no se cambia: se quita y se agrega otra
  }));

/** Une filas repetidas (misma variante) sumando cantidades, como hace el backend. */
function addRow(rows, row) {
  const same = rows.find((r) => r.variantId === row.variantId);
  if (same) return rows.map((r) => (r === same ? { ...r, quantity: r.quantity + row.quantity } : r));
  return [...rows, row];
}

// Como el backend: de 7 a 15 dígitos (un fijo se puede guardar, pero no recibe WhatsApp).
const phoneDigits = (p) => String(p).replace(/\D/g, '').length;

function validate(customer, rows) {
  const e = {};
  if (customer.name.trim().length < 2) e.name = 'Escribe el nombre del cliente.';
  const digits = phoneDigits(customer.phone);
  if (digits < 7 || digits > 15) e.phone = 'Escribe un teléfono de 7 a 15 dígitos (p. ej. 0991234567).';
  if (rows.length === 0) e.items = 'Agrega al menos un producto.';
  if (rows.some((r) => !(r.quantity >= 1))) e.items = 'Las cantidades deben ser 1 o más.';
  return e;
}

/**
 * /admin/cotizaciones/nueva y /admin/cotizaciones/:id (admin y vendedor).
 *
 * - Cliente (nombre y teléfono) y productos con variante y cantidad.
 * - Precio: los ítems nuevos se cotizan al precio actual; los ya guardados
 *   conservan su precio acordado (lo decide el backend).
 * - Total en vivo; el del servidor manda al guardar.
 * - Enviar por WhatsApp (enlace wa.me armado aquí con lo guardado, al celular del cliente) y
 *   cambiar el estado: Recibida → Confirmada → Vendida / Cancelada.
 * - Vendida o cancelada: solo lectura.
 */
export default function QuotationEditor() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const location = useLocation();

  const [quotation, setQuotation] = useState(null);
  const [customer, setCustomer] = useState({ name: '', phone: '' });
  const [rows, setRows] = useState([]);
  const [loadState, setLoadState] = useState(isNew ? 'ready' : 'loading');
  const [loadError, setLoadError] = useState('');
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  // "Cotización COT-… creada" llega en el estado de la navegación al pasar de /nueva a /:id.
  const [notice, setNotice] = useState(location.state?.notice ?? '');
  useEffect(() => {
    if (location.state?.notice) setNotice(location.state.notice);
  }, [location.key, location.state]);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [version, setVersion] = useState(0);

  const loadFrom = (q) => {
    setQuotation(q);
    setCustomer({ name: q.customer.name, phone: q.customer.phone });
    setRows(toRows(q.items));
    setDirty(false);
  };

  useEffect(() => {
    if (isNew) return undefined;
    const controller = new AbortController();
    setLoadState('loading');
    getQuotation(id, { signal: controller.signal })
      .then((q) => {
        loadFrom(q);
        setLoadState('ready');
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setLoadError(err.status === 404 ? 'La cotización no existe.' : err.message);
        setLoadState('error');
      });
    return () => controller.abort();
  }, [id, isNew, version]);

  const locked = quotation ? isFinal(quotation.status) : false;
  const total = useMemo(() => quotationTotal(rows), [rows]);

  const touch = () => {
    setDirty(true);
    setNotice('');
  };

  const addProduct = (product, matchedVariantId) => {
    const variants = (product.variants ?? []).map((v) => ({ _id: String(v._id), label: v.label, sku: v.sku, stock: v.stock }));
    const chosen = variants.find((v) => v._id === String(matchedVariantId)) ?? variants[0];
    if (!chosen) return;
    setRows((current) =>
      addRow(current, {
        key: keyOf(),
        productId: product._id,
        variantId: chosen._id,
        name: product.name,
        label: chosen.label,
        sku: chosen.sku,
        price: product.price,
        quantity: 1,
        stock: chosen.stock,
        variants: variants.length > 1 ? variants : null,
      }),
    );
    setErrors((e) => ({ ...e, items: undefined }));
    touch();
  };

  const changeRow = (key, changes) => {
    setRows((current) => current.map((r) => (r.key === key ? { ...r, ...changes } : r)));
    touch();
  };

  const changeVariant = (row, variantId) => {
    const v = row.variants.find((x) => x._id === variantId);
    // Si esa variante ya está en otra fila, se suman.
    setRows((current) => addRow(current.filter((r) => r.key !== row.key), { ...row, variantId, label: v.label, sku: v.sku, stock: v.stock }));
    touch();
  };

  const removeRow = (key) => {
    setRows((current) => current.filter((r) => r.key !== key));
    touch();
  };

  const save = async (e) => {
    e.preventDefault();
    setServerError('');
    const found = validate(customer, rows);
    setErrors(found);
    if (Object.keys(found).length) return;

    const body = {
      customer: { name: customer.name.trim(), phone: customer.phone.trim() },
      items: rows.map((r) => ({ productId: r.productId, variantId: r.variantId, quantity: r.quantity })),
    };
    setSaving(true);
    try {
      if (isNew) {
        const created = await createQuotation(body);
        navigate(`/admin/cotizaciones/${created._id}`, { replace: true, state: { notice: `Cotización ${created.code} creada.` } });
        return;
      }
      loadFrom(await updateQuotation(id, body));
      setNotice('Cambios guardados.');
    } catch (err) {
      const code = err.data?.error?.code;
      if (code === 'QUOTATION_LOCKED') {
        setServerError('Esta cotización ya está cerrada (vendida o cancelada) y no se puede editar.');
        setVersion((v) => v + 1);
      } else if (code === 'QUOTATION_CHANGED') {
        setServerError('Otra persona cambió esta cotización. Se cargó la versión actual: revisa y vuelve a guardar.');
        setVersion((v) => v + 1);
      } else {
        const byField = fieldErrors(err);
        setErrors({ name: byField['customer.name'], phone: byField['customer.phone'] });
        setServerError(err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  // Al pasar de /nueva a /:id puede haber un render antes de que arranque la carga.
  if (loadState === 'loading' || (!isNew && !quotation && loadState !== 'error')) return <Spinner label="Cargando cotización…" />;
  if (loadState === 'error') {
    return (
      <div className="mx-auto max-w-3xl">
        <Alert>{loadError}</Alert>
        <Link to="/admin/cotizaciones" className="mt-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline dark:text-brand-400">
          <Icon name="arrowLeft" className="h-4 w-4" />
          Volver a cotizaciones
        </Link>
      </div>
    );
  }

  // El enlace lo arma el frontend con lo GUARDADO (no con lo que se está editando).
  const customerWa = quotation ? toWhatsAppNumber(quotation.customer.phone) : '';
  const waUrl = customerWa ? whatsappLink(quotationMessage(quotation), customerWa) : '';

  return (
    <div className="mx-auto max-w-5xl animate-fade-in">
      <Link to="/admin/cotizaciones" className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline dark:text-brand-400">
        <Icon name="arrowLeft" className="h-4 w-4" />
        Cotizaciones
      </Link>

      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            {isNew ? 'Nueva cotización' : <span className="font-mono">{quotation.code}</span>}
          </h1>
          {quotation && (
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Creada {formatDateTime(quotation.createdAt)}
              {quotation.createdBy?.name ? ` por ${quotation.createdBy.name}` : ''}
            </p>
          )}
        </div>
        {quotation && <Badge tone={STATUS[quotation.status]?.tone}>{STATUS[quotation.status]?.label}</Badge>}
      </div>

      {quotation && (
        <div className="mt-4">
          <StatusSteps status={quotation.status} />
        </div>
      )}

      {notice && <Alert tone="success" className="mt-4">{notice}</Alert>}
      {serverError && <Alert className="mt-4">{serverError}</Alert>}

      <div className={`mt-6 grid gap-6 ${quotation ? 'lg:grid-cols-[minmax(0,1fr)_300px]' : ''}`}>
        <form noValidate onSubmit={save} className="space-y-6">
          <fieldset disabled={locked} className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
            <legend className="sr-only">Cliente</legend>
            <h2 className="mb-4 font-semibold text-slate-900 dark:text-slate-100">Cliente</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Nombre" value={customer.name} maxLength={80} autoComplete="off" error={errors.name}
                onChange={(e) => { setCustomer((c) => ({ ...c, name: e.target.value })); setErrors((x) => ({ ...x, name: undefined })); touch(); }} />
              <Input label="Celular (WhatsApp)" type="tel" inputMode="tel" placeholder="0991234567" value={customer.phone} maxLength={20} error={errors.phone}
                onChange={(e) => { setCustomer((c) => ({ ...c, phone: e.target.value })); setErrors((x) => ({ ...x, phone: undefined })); touch(); }} />
            </div>
          </fieldset>

          <section aria-labelledby="items-title" className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
            <div className="border-b border-slate-200 px-5 py-3 dark:border-slate-800">
              <h2 id="items-title" className="font-semibold text-slate-900 dark:text-slate-100">Productos</h2>
              {!locked && <p className="text-xs text-slate-500 dark:text-slate-400">Los productos nuevos se cotizan al precio actual; los ya guardados mantienen el precio acordado.</p>}
            </div>

            {!locked && (
              <div className="border-b border-slate-200 p-5 dark:border-slate-800">
                <ProductPicker onSelect={addProduct} label="Agregar producto" />
              </div>
            )}

            {errors.items && <p role="alert" className="px-5 pt-3 text-sm text-red-600 dark:text-red-400">{errors.items}</p>}

            {rows.length === 0 ? (
              <p className="px-5 py-6 text-sm text-slate-500 dark:text-slate-400">Aún no hay productos. Búscalos por nombre o SKU arriba.</p>
            ) : (
              <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                {rows.map((r) => {
                  const short = typeof r.stock === 'number' && r.quantity > r.stock;
                  return (
                    <li key={r.key} className="flex flex-wrap items-center gap-3 px-5 py-3">
                      <div className="min-w-0 flex-1 basis-56">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{r.name}</p>
                        {r.variants && !locked ? (
                          <label className="mt-1 block">
                            <span className="sr-only">Variante de {r.name}</span>
                            <select
                              value={r.variantId}
                              onChange={(e) => changeVariant(r, e.target.value)}
                              className="min-h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                            >
                              {r.variants.map((v) => (
                                <option key={v._id} value={v._id}>{v.label} · stock {formatStock(v.stock)}</option>
                              ))}
                            </select>
                          </label>
                        ) : (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {r.label && r.label !== 'Única' ? `${r.label} · ` : ''}{r.sku}
                          </p>
                        )}
                        {!locked && r.stock === null && <p className="text-xs font-semibold text-red-600 dark:text-red-400">Este producto ya no existe: quítalo.</p>}
                        {!locked && short && (
                          <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">Stock actual {formatStock(r.stock)}: faltan {r.quantity - Math.max(r.stock, 0)} u.</p>
                        )}
                      </div>
                      <span className="w-20 text-right text-sm tabular-nums text-slate-600 dark:text-slate-400">{formatUSD(r.price)}</span>
                      {locked ? (
                        <span className="w-24 text-center text-sm tabular-nums">× {r.quantity}</span>
                      ) : (
                        <div className="flex w-32 items-center gap-1">
                          <button type="button" aria-label={`Restar 1 a ${itemName(r)}`} disabled={r.quantity <= 1} onClick={() => changeRow(r.key, { quantity: r.quantity - 1 })}
                            className="h-9 w-9 rounded-lg ring-1 ring-slate-300 disabled:opacity-40 dark:ring-slate-700">−</button>
                          <label className="sr-only" htmlFor={`qty-${r.key}`}>Cantidad de {itemName(r)}</label>
                          <input id={`qty-${r.key}`} type="number" inputMode="numeric" min="1" value={r.quantity}
                            onChange={(e) => changeRow(r.key, { quantity: Math.max(0, Number.parseInt(e.target.value, 10) || 0) })}
                            className="h-9 w-12 rounded-lg border border-slate-300 bg-white text-center text-sm tabular-nums dark:border-slate-700 dark:bg-slate-900" />
                          <button type="button" aria-label={`Sumar 1 a ${itemName(r)}`} onClick={() => changeRow(r.key, { quantity: r.quantity + 1 })}
                            className="h-9 w-9 rounded-lg ring-1 ring-slate-300 dark:ring-slate-700">+</button>
                        </div>
                      )}
                      <span className="w-20 text-right font-semibold tabular-nums text-slate-900 dark:text-slate-100">{formatUSD(quotationTotal([r]))}</span>
                      {!locked && (
                        <Button variant="ghost" size="sm" icon="trash" aria-label={`Quitar ${itemName(r)}`} onClick={() => removeRow(r.key)}
                          className="text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40" />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="flex items-center justify-between border-t border-slate-200 px-5 py-4 dark:border-slate-800">
              <span className="text-sm text-slate-600 dark:text-slate-400">{rows.reduce((n, r) => n + r.quantity, 0)} unidades</span>
              <span className="text-sm text-slate-600 dark:text-slate-400">
                Total: <span className="font-heading text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">{formatUSD(total)}</span>
              </span>
            </div>
          </section>

          {!locked && (
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Link to="/admin/cotizaciones" className="inline-flex min-h-11 items-center justify-center rounded-lg bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm ring-1 ring-inset ring-slate-300 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700">
                {isNew ? 'Cancelar' : 'Volver'}
              </Link>
              <Button type="submit" loading={saving} disabled={!isNew && !dirty}>
                {isNew ? 'Crear cotización' : 'Guardar cambios'}
              </Button>
            </div>
          )}
        </form>

        {quotation && (
          <aside className="space-y-4">
            <section aria-labelledby="enviar-title" className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
              <h2 id="enviar-title" className="font-semibold text-slate-900 dark:text-slate-100">Enviar al cliente</h2>
              {waUrl ? (
                <a
                  href={dirty ? undefined : waUrl}
                  role="link"
                  aria-disabled={dirty || undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg px-4 font-semibold text-white shadow-sm ${dirty ? 'cursor-not-allowed bg-green-600/50' : 'bg-green-600 hover:bg-green-700'}`}
                >
                  <Icon name="whatsapp" className="h-5 w-5" />
                  Enviar por WhatsApp
                </a>
              ) : (
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">El teléfono {quotation.customer.phone} no parece un celular: para enviarla por WhatsApp, guarda un celular (p. ej. 0991234567).</p>
              )}
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                {dirty ? 'Guarda los cambios antes de enviarla.' : `Se abre WhatsApp con el detalle para ${quotation.customer.phone}.`}
              </p>
            </section>

            {(quotation.nextStatuses ?? []).length > 0 && (
              <section aria-labelledby="estado-title" className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
                <h2 id="estado-title" className="mb-3 font-semibold text-slate-900 dark:text-slate-100">Estado</h2>
                <StatusControl
                  quotation={quotation}
                  disabled={dirty}
                  disabledReason="Guarda los cambios antes de cambiar el estado."
                  onChanged={(q, status) => {
                    loadFrom(q);
                    setServerError('');
                    setNotice(status === 'vendida' ? `Venta registrada: se descontó del inventario (referencia ${q.code}).` : `Cotización ${STATUS[status].label.toLowerCase()}.`);
                  }}
                  onConflict={() => {
                    setServerError('Otra persona cambió esta cotización. Se cargó la versión actual.');
                    setVersion((v) => v + 1);
                  }}
                />
              </section>
            )}

            {quotation.history?.length > 0 && (
              <section aria-labelledby="historial-title" className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
                <h2 id="historial-title" className="mb-3 font-semibold text-slate-900 dark:text-slate-100">Historial</h2>
                <ol className="space-y-2 text-sm">
                  {quotation.history.map((h, i) => (
                    <li key={`${h.status}-${i}`} className="flex items-start gap-2">
                      <span aria-hidden="true" className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-600" />
                      <span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{STATUS[h.status]?.label ?? h.status}</span>
                        <span className="block text-xs text-slate-500 dark:text-slate-400">
                          {formatDateTime(h.at)}{h.user?.name ? ` · ${h.user.name}` : ''}
                        </span>
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
