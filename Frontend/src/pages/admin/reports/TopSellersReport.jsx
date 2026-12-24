import { Link } from 'react-router';
import Alert from '../../../components/Alert.jsx';
import Badge from '../../../components/Badge.jsx';
import EmptyState from '../../../components/EmptyState.jsx';
import { formatUSD } from '../../../utils/format.js';
import { formatStock } from '../../../utils/movements.js';
import { coverageInfo, formatDecimal, formatInt } from '../../../utils/reports.js';
import { BarList, CsvButton, KpiGrid, KpiTile, ReportTable, td, tdNum, th } from './components/ReportParts.jsx';

const CSV_COLUMNS = [
  { header: 'Puesto', value: (r) => r.rank },
  { header: 'SKU', value: (r) => r.sku },
  { header: 'Producto', value: (r) => r.name },
  { header: 'Categoría', value: (r) => r.category?.name ?? '' },
  { header: 'Unidades', value: (r) => r.units },
  { header: 'Ventas', value: (r) => r.sales },
  { header: 'Ingreso', value: (r) => r.revenue ?? '' },
  { header: 'Unidades sin precio', value: (r) => r.unitsWithoutPrice },
  { header: 'Unidades por cotización', value: (r) => r.quotationUnits },
  { header: 'Por día', value: (r) => r.perDay },
  { header: 'Stock', value: (r) => r.stock },
  { header: 'Días de cobertura', value: (r) => r.coverageDays },
  { header: 'Rotación', value: (r) => r.rotation ?? '' },
  { header: 'Variantes', value: (r) => r.variants.map((v) => `${v.label}: ${v.units}`).join(', ') },
];

const variantsText = (variants) =>
  variants.length > 1 || (variants[0] && variants[0].label !== 'Única') ? variants.map((v) => `${v.label} ${formatInt(v.units)}`).join(' · ') : '';

/**
 * Más vendidos del período: cifras, gráfico de unidades por producto y tabla
 * con ingreso, cobertura (cuántos días dura el stock) y rotación.
 *
 * Ingreso = suma de lo vendido con el precio que se guardó en cada venta.
 * Las ventas anteriores a que se guardara el precio no se estiman con el de
 * hoy: se cuentan en unitsWithoutPrice y el ingreso se marca como parcial
 * (o "Sin precio" si ninguna lo tiene, revenue null).
 */
export default function TopSellersReport({ data, loading }) {
  if (data.items.length === 0) {
    return <EmptyState icon="trending" title="Sin ventas en este período" description="Prueba con un período más largo u otra categoría." />;
  }
  const rows = data.items.map((item, i) => ({ ...item, rank: i + 1 }));
  const soonOut = rows.filter((r) => r.coverageDays < 7).length;
  const partial = data.summary.unitsWithoutPrice ?? 0;

  return (
    <div className="space-y-4">
      <KpiGrid>
        <KpiTile
          label="Ingresos"
          value={data.summary.revenue === null ? '—' : formatUSD(data.summary.revenue)}
          hint={data.summary.revenue === null ? 'ventas sin precio guardado' : partial > 0 ? 'parcial (ver aviso)' : 'con el precio de cada venta'}
          tone={partial > 0 && data.summary.revenue !== null ? 'warning' : 'neutral'}
        />
        <KpiTile
          label="Unidades vendidas"
          value={formatInt(data.summary.units)}
          hint={`${formatInt(data.summary.products)} ${data.summary.products === 1 ? 'producto' : 'productos'} en ${formatInt(data.days)} ${data.days === 1 ? 'día' : 'días'}`}
        />
        <KpiTile label="Ventas registradas" value={formatInt(data.summary.sales)} hint="mostrador y cotizaciones" />
        <KpiTile
          label="Se agotan en menos de 7 días"
          value={formatInt(soonOut)}
          hint={`de los ${formatInt(rows.length)} más vendidos`}
          tone={soonOut > 0 ? 'danger' : 'neutral'}
        />
      </KpiGrid>

      {partial > 0 && (
        <Alert tone="info">
          {formatInt(partial)} {partial === 1 ? 'unidad se vendió' : 'unidades se vendieron'} antes de que se guardara el precio de cada venta.
          Los ingresos no las incluyen, para no calcularlas con el precio de hoy.
        </Alert>
      )}

      <BarList
        title={`Unidades vendidas · top ${rows.length}`}
        unit="unidades"
        rows={rows.slice(0, 10).map((r) => ({
          key: r.productId,
          label: r.name,
          value: r.units,
          valueText: formatInt(r.units),
          detail: `${r.revenue === null ? 'Sin precio' : formatUSD(r.revenue)} · ${formatInt(r.sales)} ${r.sales === 1 ? 'venta' : 'ventas'} · ${formatDecimal(r.perDay)} por día${r.quotationUnits ? ` · ${formatInt(r.quotationUnits)} por cotización` : ''}`,
        }))}
      />

      <div className="flex justify-end">
        <CsvButton filename={`mas-vendidos_${data.from}_${data.to}.csv`} rows={rows} columns={CSV_COLUMNS} />
      </div>

      <ReportTable
        caption="Productos más vendidos"
        loading={loading}
        minWidth={640}
        head={
          <>
            <th scope="col" className={`${th} w-12 text-right`}>#</th>
            <th scope="col" className={th}>Producto</th>
            <th scope="col" className={`${th} text-right`}>Unidades</th>
            <th scope="col" className={`${th} text-right`}>Ingreso</th>
            <th scope="col" className={`${th} hidden text-right md:table-cell`}>Por día</th>
            <th scope="col" className={`${th} text-right`}>Stock</th>
            <th scope="col" className={th}>Cobertura</th>
            <th scope="col" className={`${th} hidden text-right lg:table-cell`}>Rotación</th>
          </>
        }
      >
        {rows.map((r) => {
          const cov = coverageInfo(r.coverageDays, r.stock);
          const detail = variantsText(r.variants);
          return (
            <tr key={r.productId} className="transition-colors duration-150 hover:bg-slate-50 dark:hover:bg-slate-800/50">
              <td className={`${tdNum} text-slate-500 dark:text-slate-400`}>{r.rank}</td>
              <td className={td}>
                <Link to={`/admin/kardex/${r.productId}`} className="font-medium text-slate-900 hover:text-brand-700 hover:underline dark:text-slate-100 dark:hover:text-brand-300">
                  {r.name}
                </Link>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {r.sku}
                  {r.category ? ` · ${r.category.name}` : ''}
                </p>
                {detail && <p className="text-xs text-slate-500 dark:text-slate-400">{detail}</p>}
              </td>
              <td className={tdNum}>
                <span className="font-semibold text-slate-900 dark:text-slate-100">{formatInt(r.units)}</span>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {formatInt(r.sales)} {r.sales === 1 ? 'venta' : 'ventas'}
                </p>
              </td>
              <td className={`${tdNum} whitespace-nowrap`}>
                {r.revenue === null ? (
                  <span className="text-xs text-slate-500 dark:text-slate-400" title="Vendido antes de que se guardara el precio de venta">Sin precio</span>
                ) : (
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{formatUSD(r.revenue)}</span>
                )}
                {r.revenue !== null && r.unitsWithoutPrice > 0 && (
                  <p className="text-xs text-amber-700 dark:text-amber-300">parcial · {formatInt(r.unitsWithoutPrice)} u. sin precio</p>
                )}
              </td>
              <td className={`${tdNum} hidden text-slate-600 md:table-cell dark:text-slate-400`}>{formatDecimal(r.perDay)}</td>
              <td className={`${tdNum} ${r.stock < 0 ? 'font-semibold text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-slate-100'}`}>{formatStock(r.stock)}</td>
              <td className={td}>
                {cov.tone === 'neutral' ? <span className="text-slate-700 dark:text-slate-300">{cov.text}</span> : <Badge tone={cov.tone}>{cov.text}</Badge>}
              </td>
              <td className={`${tdNum} hidden text-slate-600 lg:table-cell dark:text-slate-400`} title="Veces que se vendió el stock promedio del período">
                {r.rotation === null ? 'Sin datos' : `${formatDecimal(r.rotation)}×`}
              </td>
            </tr>
          );
        })}
      </ReportTable>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Ingreso: lo vendido con el precio guardado en cada venta (en una cotización, el precio acordado). Cobertura: días que
        dura el stock actual al ritmo de venta del período. Rotación: veces que se vendió el stock promedio.
      </p>
    </div>
  );
}
