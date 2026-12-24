import { Link } from 'react-router';
import EmptyState from '../../../components/EmptyState.jsx';
import { formatUSD } from '../../../utils/format.js';
import { formatDate, formatInt } from '../../../utils/reports.js';
import { CsvButton, KpiGrid, KpiTile, ReportTable, td, tdNum, th } from './components/ReportParts.jsx';

const CSV_COLUMNS = [
  { header: 'SKU', value: (r) => r.sku },
  { header: 'Producto', value: (r) => r.name },
  { header: 'Categoría', value: (r) => r.category?.name ?? '' },
  { header: 'Stock', value: (r) => r.stock },
  { header: 'Valor al costo', value: (r) => r.value },
  { header: 'Última venta', value: (r) => (r.lastSaleAt ? r.lastSaleAt.slice(0, 10) : 'Nunca') },
  { header: 'Días sin venta', value: (r) => r.daysWithoutSale },
];

/**
 * Sin movimiento: productos con stock que no se venden desde hace `days`
 * días. Ordenados por el dinero que tienen parado (stock × costo) para saber
 * qué conviene rematar o dejar de comprar primero.
 */
export default function NoSalesReport({ data, loading }) {
  if (data.items.length === 0) {
    return <EmptyState icon="check" title="Todo se está vendiendo" description={`Todos los productos con stock tuvieron ventas en los últimos ${data.days} días.`} />;
  }
  const never = data.items.filter((r) => !r.lastSaleAt).length;

  return (
    <div className="space-y-4">
      <KpiGrid>
        <KpiTile label="Productos sin ventas" value={formatInt(data.summary.products)} hint={`desde el ${formatDate(`${data.since}T12:00:00-05:00`)}`} tone="warning" />
        <KpiTile label="Unidades paradas" value={formatInt(data.summary.units)} />
        <KpiTile label="Capital inmovilizado" value={formatUSD(data.summary.value)} hint="stock × costo" />
        <KpiTile label="Nunca vendidos" value={formatInt(never)} hint="sin ninguna venta registrada" />
      </KpiGrid>

      <div className="flex justify-end">
        <CsvButton filename={`sin-movimiento_${data.days}-dias.csv`} rows={data.items} columns={CSV_COLUMNS} />
      </div>

      <ReportTable
        caption={`Productos sin ventas en los últimos ${data.days} días`}
        loading={loading}
        minWidth={600}
        head={
          <>
            <th scope="col" className={th}>Producto</th>
            <th scope="col" className={`${th} text-right`}>Stock</th>
            <th scope="col" className={`${th} text-right`}>Valor al costo</th>
            <th scope="col" className={th}>Última venta</th>
            <th scope="col" className={`${th} text-right`}>Días sin venta</th>
          </>
        }
      >
        {data.items.map((r) => (
          <tr key={r.productId} className="transition-colors duration-150 hover:bg-slate-50 dark:hover:bg-slate-800/50">
            <td className={td}>
              <Link to={`/admin/kardex/${r.productId}`} className="font-medium text-slate-900 hover:text-brand-700 hover:underline dark:text-slate-100 dark:hover:text-brand-300">
                {r.name}
              </Link>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {r.sku}
                {r.category ? ` · ${r.category.name}` : ''}
              </p>
            </td>
            <td className={`${tdNum} text-slate-900 dark:text-slate-100`}>{formatInt(r.stock)}</td>
            <td className={`${tdNum} font-semibold text-slate-900 dark:text-slate-100`}>{formatUSD(r.value)}</td>
            <td className={`${td} text-slate-600 dark:text-slate-400`}>{r.lastSaleAt ? formatDate(r.lastSaleAt) : <em className="not-italic text-amber-700 dark:text-amber-300">Nunca vendido</em>}</td>
            <td className={`${tdNum} text-slate-900 dark:text-slate-100`}>{formatInt(r.daysWithoutSale)}</td>
          </tr>
        ))}
      </ReportTable>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Se mide por ventas: una compra o un ajuste no cuentan. Los productos creados dentro del plazo no aparecen. Si nunca se vendió, los días cuentan desde que se creó.
      </p>
    </div>
  );
}
