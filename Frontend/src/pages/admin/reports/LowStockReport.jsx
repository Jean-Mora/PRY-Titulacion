import { Link } from 'react-router';
import EmptyState from '../../../components/EmptyState.jsx';
import StockLevel from '../../../components/StockLevel.jsx';
import { formatInt, variantName } from '../../../utils/reports.js';
import { CsvButton, KpiGrid, KpiTile, ReportTable, td, tdNum, th } from './components/ReportParts.jsx';

const CSV_COLUMNS = [
  { header: 'SKU', value: (r) => r.sku },
  { header: 'Producto', value: (r) => r.name },
  { header: 'Variante', value: (r) => r.label },
  { header: 'Categoría', value: (r) => r.category?.name ?? '' },
  { header: 'Stock', value: (r) => r.stock },
  { header: 'Stock mínimo', value: (r) => r.stockMin },
  { header: 'Faltan para el mínimo', value: (r) => r.missing },
];

/**
 * Stock mínimo: variantes en o bajo su mínimo (estado actual, no depende del
 * período). Sirve como lista de compras: "Para el mínimo" dice cuánto reponer.
 */
export default function LowStockReport({ data, loading }) {
  if (data.items.length === 0) {
    return <EmptyState icon="check" title="Todo sobre el mínimo" description="Ninguna variante está en o bajo su stock mínimo." />;
  }
  const toBuy = data.items.reduce((sum, r) => sum + Math.max(0, r.missing), 0);

  return (
    <div className="space-y-4">
      <KpiGrid>
        <KpiTile label="Variantes bajo el mínimo" value={formatInt(data.summary.variants)} tone="warning" />
        <KpiTile label="Agotadas o en faltante" value={formatInt(data.summary.outOfStock)} hint="stock en 0 o negativo" tone={data.summary.outOfStock > 0 ? 'danger' : 'neutral'} />
        <KpiTile label="Unidades para llegar al mínimo" value={formatInt(toBuy)} hint="suma de lo que falta" />
      </KpiGrid>

      <div className="flex justify-end">
        <CsvButton filename="stock-minimo.csv" rows={data.items} columns={CSV_COLUMNS} />
      </div>

      <ReportTable
        caption="Variantes en o bajo su stock mínimo"
        loading={loading}
        minWidth={520}
        head={
          <>
            <th scope="col" className={th}>Producto</th>
            <th scope="col" className={`${th} hidden md:table-cell`}>Categoría</th>
            <th scope="col" className={`${th} w-64`}>Stock</th>
            <th scope="col" className={`${th} text-right`}>Para el mínimo</th>
          </>
        }
      >
        {data.items.map((r) => (
          <tr key={r.variantId} className="transition-colors duration-150 hover:bg-slate-50 dark:hover:bg-slate-800/50">
            <td className={td}>
              <Link to={`/admin/kardex/${r.productId}?variante=${r.variantId}`} className="font-medium text-slate-900 hover:text-brand-700 hover:underline dark:text-slate-100 dark:hover:text-brand-300">
                {variantName(r)}
              </Link>
              <p className="text-xs text-slate-500 dark:text-slate-400">{r.sku}</p>
            </td>
            <td className={`${td} hidden text-slate-600 md:table-cell dark:text-slate-400`}>{r.category?.name ?? '—'}</td>
            <td className={td}>
              <StockLevel stock={r.stock} stockMin={r.stockMin} />
            </td>
            <td className={`${tdNum} font-semibold text-slate-900 dark:text-slate-100`}>
              {r.missing > 0 ? `+${formatInt(r.missing)}` : '—'}
            </td>
          </tr>
        ))}
      </ReportTable>
    </div>
  );
}
