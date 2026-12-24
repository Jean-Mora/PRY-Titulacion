import { Link } from 'react-router';
import EmptyState from '../../../components/EmptyState.jsx';
import { formatUSD } from '../../../utils/format.js';
import { STATUS } from '../../../utils/quotations.js';
import { formatHours, formatInt, formatPercent } from '../../../utils/reports.js';
import { BarList, KpiGrid, KpiTile } from './components/ReportParts.jsx';

/**
 * Conversión de cotizaciones: de las cotizaciones CREADAS en el período,
 * cuántas terminaron en venta, cuánto se vendió y en cuánto tiempo.
 */
export default function ConversionReport({ data }) {
  if (data.total === 0) {
    return (
      <EmptyState
        icon="chat"
        title="Sin cotizaciones en este período"
        description="Aquí verás cuántas cotizaciones terminan en venta."
        action={
          <Link to="/admin/cotizaciones/nueva" className="font-semibold text-brand-700 underline underline-offset-2 dark:text-brand-300">
            Crear una cotización
          </Link>
        }
      />
    );
  }
  const pending = data.byStatus.recibida + data.byStatus.confirmada;
  const share = (n) => (data.total > 0 ? Math.round((n / data.total) * 1000) / 10 : 0);

  return (
    <div className="space-y-4">
      <KpiGrid>
        <KpiTile label="Tasa de conversión" value={formatPercent(data.conversionRate)} hint={`${formatInt(data.byStatus.vendida)} ${data.byStatus.vendida === 1 ? 'vendida' : 'vendidas'} de ${formatInt(data.total)}`} />
        <KpiTile
          label="Tasa de cierre"
          value={formatPercent(data.closedRate)}
          hint={data.closedRate === null ? 'aún no hay cotizaciones cerradas' : 'vendidas entre vendidas y canceladas'}
        />
        <KpiTile label="Monto vendido" value={formatUSD(data.soldAmount)} hint={`de ${formatUSD(data.quotedAmount)} cotizados`} />
        <KpiTile label="Tiempo hasta la venta" value={formatHours(data.averageHoursToSale)} hint={data.averageHoursToSale === null ? 'sin ventas todavía' : 'promedio desde que se creó'} />
      </KpiGrid>

      <BarList
        title={`Estado de las ${formatInt(data.total)} cotizaciones del período`}
        unit="cotizaciones"
        rows={Object.keys(STATUS).map((status) => ({
          key: status,
          label: STATUS[status].label,
          value: data.byStatus[status] ?? 0,
          valueText: formatInt(data.byStatus[status] ?? 0),
          detail: `${String(share(data.byStatus[status] ?? 0)).replace('.', ',')} % del total`,
        }))}
      />

      {pending > 0 && (
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {formatInt(pending)} {pending === 1 ? 'cotización sigue abierta' : 'cotizaciones siguen abiertas'} (recibidas o confirmadas).{' '}
          <Link to="/admin/cotizaciones?estado=confirmada" className="font-semibold text-brand-700 underline underline-offset-2 dark:text-brand-300">
            Ver las confirmadas
          </Link>
        </p>
      )}
    </div>
  );
}
