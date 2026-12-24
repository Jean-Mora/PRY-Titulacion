import { formatUSD } from '../../../../utils/format.js';
import { saleAmount } from '../../../../utils/movements.js';

/**
 * Celda de precio de un movimiento (kárdex e inventario): total de la venta y
 * precio unitario guardado. Entradas y ajustes no tienen precio (vacío); una
 * venta anterior a que se guardara el precio muestra "Sin precio".
 */
export default function SalePrice({ movement }) {
  const amount = saleAmount(movement);
  if (amount) {
    return (
      <>
        <span className="font-semibold text-slate-900 dark:text-slate-100">{formatUSD(amount.total)}</span>
        <span className="block text-xs text-slate-500 dark:text-slate-400">{formatUSD(amount.unit)} c/u</span>
      </>
    );
  }
  if (movement.type !== 'salida') return null;
  return (
    <span className="text-xs text-slate-500 dark:text-slate-400" title="Venta registrada antes de que se guardara el precio de venta">
      Sin precio
    </span>
  );
}
