import { useState } from 'react';
import { changeQuotationStatus } from '../../../api/quotations.js';
import { useInventorySettings } from '../../../hooks/useInventorySettings.js';
import { formatUSD } from '../../../utils/format.js';
import { STATUS, itemName } from '../../../utils/quotations.js';
import Alert from '../../../components/Alert.jsx';
import Button from '../../../components/Button.jsx';
import Modal from '../../../components/Modal.jsx';

const ACTIONS = {
  confirmada: { label: 'Confirmar', icon: 'check', variant: 'secondary' },
  vendida: { label: 'Marcar como vendida', icon: 'receipt', variant: 'primary' },
  cancelada: { label: 'Cancelar cotización', icon: 'close', variant: 'ghost' },
};

/** Línea de tiempo de estados (Recibida → Confirmada → Vendida / Cancelada). */
export function StatusSteps({ status }) {
  const steps = status === 'cancelada' ? ['recibida', 'cancelada'] : ['recibida', 'confirmada', 'vendida'];
  const reached = steps.indexOf(status);
  return (
    <ol className="flex flex-wrap items-center gap-2 text-sm" aria-label="Estado de la cotización">
      {steps.map((s, i) => (
        <li key={s} className="flex items-center gap-2" aria-current={i === reached ? 'step' : undefined}>
          <span
            className={`rounded-full px-3 py-1 font-semibold ${
              i < reached
                ? 'bg-green-50 text-green-800 dark:bg-green-950/60 dark:text-green-300'
                : i === reached
                  ? s === 'cancelada'
                    ? 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100'
                    : 'bg-brand-700 text-white'
                  : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            {STATUS[s].label}
          </span>
          {i < steps.length - 1 && <span aria-hidden="true" className="h-px w-5 bg-slate-300 dark:bg-slate-700" />}
        </li>
      ))}
    </ol>
  );
}

/**
 * Botones para cambiar el estado según nextStatuses (lo decide el backend).
 * Vender y cancelar piden confirmación: vender descuenta el inventario
 * (todos los ítems o ninguno) y ambos estados son finales.
 */
export default function StatusControl({ quotation, disabled, disabledReason, onChanged, onConflict }) {
  const [confirm, setConfirm] = useState(null); // 'vendida' | 'cancelada' | null
  const [error, setError] = useState('');
  const [saving, setSaving] = useState('');
  const next = quotation.nextStatuses ?? [];
  const { allowNegativeStock } = useInventorySettings();

  const apply = async (status) => {
    setSaving(status);
    setError('');
    try {
      const updated = await changeQuotationStatus(quotation._id, status);
      setConfirm(null);
      onChanged(updated, status);
    } catch (err) {
      if (err.data?.error?.code === 'QUOTATION_CHANGED') {
        setConfirm(null);
        onConflict?.(err.message);
      } else {
        setError(err.message);
      }
    } finally {
      setSaving('');
    }
  };

  if (next.length === 0) return null;

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {next.map((s) => {
          const a = ACTIONS[s];
          if (!a) return null;
          return (
            <Button
              key={s}
              variant={a.variant}
              icon={a.icon}
              disabled={disabled}
              title={disabled ? disabledReason : undefined}
              loading={saving === s && !confirm}
              className={s === 'cancelada' ? 'text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40' : ''}
              onClick={() => (s === 'confirmada' ? apply(s) : setConfirm(s))}
            >
              {a.label}
            </Button>
          );
        })}
      </div>
      {disabled && disabledReason && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{disabledReason}</p>}
      {error && !confirm && <Alert className="mt-3">{error}</Alert>}

      {confirm && (
        <Modal
          open
          size={confirm === 'vendida' ? 'lg' : 'sm'}
          title={confirm === 'vendida' ? `Vender ${quotation.code}` : `Cancelar ${quotation.code}`}
          onClose={() => setConfirm(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirm(null)}>Volver</Button>
              <Button variant={confirm === 'vendida' ? 'primary' : 'danger'} loading={Boolean(saving)} onClick={() => apply(confirm)}>
                {confirm === 'vendida' ? 'Sí, registrar la venta' : 'Sí, cancelar'}
              </Button>
            </>
          }
        >
          {error && <Alert className="mb-3">{error}</Alert>}
          {confirm === 'vendida' ? (
            <>
              <p className="text-sm text-slate-700 dark:text-slate-300">
                Se registrará una salida de inventario por cada producto (todos o ninguno). La cotización quedará <strong>Vendida</strong> y ya no se podrá editar.
              </p>
              <ul className="mt-3 divide-y divide-slate-200 rounded-lg ring-1 ring-slate-200 dark:divide-slate-800 dark:ring-slate-800">
                {quotation.items.map((i) => {
                  const short = typeof i.stock === 'number' && i.quantity > i.stock;
                  return (
                    <li key={`${i.productId}-${i.variantId}`} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                      <span className="min-w-0">
                        <span className="font-medium text-slate-900 dark:text-slate-100">{i.quantity} × {itemName(i)}</span>
                        {short && (
                          <span className={`block text-xs font-semibold ${allowNegativeStock ? 'text-amber-700 dark:text-amber-300' : 'text-red-600 dark:text-red-400'}`}>
                            Stock actual: {i.stock}. {allowNegativeStock ? 'Quedará en negativo.' : 'No alcanza: el servidor rechazará la venta.'}
                          </span>
                        )}
                        {i.stock === null && <span className="block text-xs font-semibold text-red-600 dark:text-red-400">Este producto ya no existe: la venta será rechazada.</span>}
                      </span>
                      <span className="tabular-nums text-slate-700 dark:text-slate-300">{formatUSD(i.subtotal ?? i.price * i.quantity)}</span>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-3 text-right font-semibold text-slate-900 dark:text-slate-100">Total: {formatUSD(quotation.total)}</p>
            </>
          ) : (
            <p className="text-sm text-slate-700 dark:text-slate-300">
              La cotización de <strong>{quotation.customer.name}</strong> quedará cancelada. No se descuenta nada del inventario y ya no se podrá editar.
            </p>
          )}
        </Modal>
      )}
    </div>
  );
}
