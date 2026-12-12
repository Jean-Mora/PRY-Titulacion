import { useState } from 'react';
import { createMovement } from '../../../api/movements.js';
import { applyStockUpdate, useStockLive } from '../../../hooks/useStockLive.js';
import { formatSigned, formatStock } from '../../../utils/movements.js';
import { fieldErrors } from '../../../utils/apiErrors.js';
import Alert from '../../../components/Alert.jsx';
import Button from '../../../components/Button.jsx';
import Icon from '../../../components/Icon.jsx';
import Input from '../../../components/Input.jsx';
import Modal from '../../../components/Modal.jsx';
import Select from '../../../components/Select.jsx';
import ProductPicker from './components/ProductPicker.jsx';

const TITLES = { entrada: 'Registrar entrada', ajuste: 'Ajuste por conteo físico' };
const HELP = {
  entrada: 'Mercadería que llega del proveedor. Suma al stock.',
  ajuste: 'Cuenta lo que hay en la percha y escribe el número real. El sistema registra la diferencia.',
};

/**
 * Formulario (en modal) de movimientos del administrador: entrada por compra
 * o ajuste por conteo. La salida por venta se hace en /admin/venta.
 *
 * Entrada: cantidad que llega (≥ 1) y referencia (n.º de factura).
 * Ajuste: stock contado (≥ 0); se muestra la diferencia antes de guardar.
 */
export default function MovementForm({ type, initialProduct = null, onClose, onSaved }) {
  const [product, setProduct] = useState(initialProduct);
  const [variantId, setVariantId] = useState(initialProduct?.variants?.length === 1 ? String(initialProduct.variants[0]._id) : '');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [saving, setSaving] = useState(false);

  useStockLive({ onUpdate: (u) => setProduct((p) => applyStockUpdate(p, u)) });

  const variant = product?.variants.find((v) => String(v._id) === variantId);
  const value = amount.trim() === '' ? null : Number(amount);
  const isInt = value !== null && Number.isInteger(value);
  const diff = type === 'ajuste' && variant && isInt ? value - variant.stock : null;
  const after = !variant || !isInt ? null : type === 'entrada' ? variant.stock + value : value;

  const choose = (p, matched) => {
    setProduct(p);
    setVariantId(matched ? String(matched) : p.variants.length === 1 ? String(p.variants[0]._id) : '');
    setErrors({});
    setServerError('');
  };

  const submit = async (e) => {
    e.preventDefault();
    const found = {};
    if (!product) found.product = 'Elige un producto.';
    else if (!variant) found.variantId = 'Elige la variante.';
    if (type === 'entrada' && (!isInt || value < 1)) found.amount = 'Escribe una cantidad entera mayor que 0.';
    if (type === 'ajuste' && (!isInt || value < 0)) found.amount = 'Escribe el número contado (entero, 0 o más).';
    else if (type === 'ajuste' && diff === 0) found.amount = 'Es igual al stock actual: no hay nada que ajustar.';
    setErrors(found);
    if (Object.keys(found).length) return;

    setSaving(true);
    setServerError('');
    try {
      const body = {
        type,
        productId: product._id,
        variantId: variant._id,
        ...(type === 'entrada' ? { quantity: value } : { countedStock: value }),
        ...(reference.trim() ? { reference: reference.trim() } : {}),
      };
      onSaved(await createMovement(body));
    } catch (err) {
      const byField = fieldErrors(err);
      setErrors({ amount: byField.quantity ?? byField.countedStock, ...byField });
      setServerError(err.message);
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      size="lg"
      title={TITLES[type]}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="movement-form" loading={saving}>
            {type === 'entrada' ? 'Registrar entrada' : 'Guardar ajuste'}
          </Button>
        </>
      }
    >
      <form id="movement-form" noValidate onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-600 dark:text-slate-400">{HELP[type]}</p>
        {serverError && <Alert>{serverError}</Alert>}

        {!product ? (
          <div>
            <ProductPicker onSelect={choose} onlyActive={false} autoFocus />
            {errors.product && <p className="mt-1.5 text-sm text-red-600 dark:text-red-400">{errors.product}</p>}
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200 dark:bg-slate-800/60 dark:ring-slate-700">
            <Icon name="box" className="h-5 w-5 text-slate-400" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-slate-900 dark:text-slate-100">{product.name}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{product.sku}</p>
            </div>
            {!initialProduct && (
              <Button variant="ghost" size="sm" onClick={() => { setProduct(null); setVariantId(''); }}>
                Cambiar
              </Button>
            )}
          </div>
        )}

        {product && (
          <>
            <Select
              label="Variante"
              placeholder={product.variants.length > 1 ? 'Elige la variante' : undefined}
              options={product.variants.map((v) => ({ value: String(v._id), label: `${v.label} · ${v.sku} · stock ${formatStock(v.stock)}` }))}
              value={variantId}
              onChange={(e) => {
                setVariantId(e.target.value);
                setErrors((x) => ({ ...x, variantId: undefined }));
              }}
              error={errors.variantId}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label={type === 'entrada' ? 'Cantidad que llega' : 'Stock contado'}
                type="number"
                inputMode="numeric"
                min={type === 'entrada' ? 1 : 0}
                step="1"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setErrors((x) => ({ ...x, amount: undefined }));
                }}
                error={errors.amount}
                hint={variant ? `Stock actual: ${formatStock(variant.stock)}` : undefined}
              />
              <Input
                label={type === 'entrada' ? 'Referencia (n.º de factura)' : 'Nota (opcional)'}
                value={reference}
                maxLength={120}
                onChange={(e) => setReference(e.target.value)}
                error={errors.reference}
                placeholder={type === 'entrada' ? 'FAC-001-234' : 'Conteo de fin de mes'}
              />
            </div>

            {variant && after !== null && (
              <p role="status" className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-900 dark:bg-brand-950 dark:text-brand-200">
                {type === 'entrada' ? (
                  <>Stock: {formatStock(variant.stock)} → <strong className="tabular-nums">{formatStock(after)}</strong>{after < 0 ? ' (sigue en negativo)' : ''}</>
                ) : (
                  <>
                    Diferencia: <strong className="tabular-nums">{formatSigned(diff)}</strong> · Stock: {formatStock(variant.stock)} →{' '}
                    <strong className="tabular-nums">{formatStock(after)}</strong>
                  </>
                )}
              </p>
            )}
          </>
        )}
      </form>
    </Modal>
  );
}
