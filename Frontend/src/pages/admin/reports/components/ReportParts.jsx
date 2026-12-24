import { useState } from 'react';
import Icon from '../../../../components/Icon.jsx';
import { downloadText } from '../../../../utils/download.js';
import { toCsv } from '../../../../utils/reports.js';

/**
 * Piezas comunes de los reportes: cifras destacadas, gráfico de barras
 * horizontales, tabla y botón de descarga CSV.
 */

/** Cifra destacada. hint = línea pequeña de contexto. */
export function KpiTile({ label, value, hint, tone = 'neutral' }) {
  const color = tone === 'danger' ? 'text-red-600 dark:text-red-400' : tone === 'warning' ? 'text-amber-700 dark:text-amber-300' : 'text-slate-900 dark:text-slate-100';
  return (
    <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
      <dt className="text-sm text-slate-600 dark:text-slate-400">{label}</dt>
      <dd className={`mt-1 text-2xl font-bold tabular-nums ${color}`}>{value}</dd>
      {hint && <dd className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{hint}</dd>}
    </div>
  );
}

export function KpiGrid({ children }) {
  return <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">{children}</dl>;
}

/**
 * Barras horizontales de una sola serie (un solo color: la identidad la da la
 * etiqueta, no el color). Cada fila muestra su valor escrito; al pasar el
 * mouse o enfocar con el teclado aparece el detalle.
 *
 * rows = [{ key, label, value, valueText, detail? }]
 */
export function BarList({ title, rows, unit }) {
  const [active, setActive] = useState(null);
  const max = Math.max(...rows.map((r) => r.value), 0) || 1;

  return (
    <figure className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5 dark:bg-slate-900 dark:ring-slate-800">
      <figcaption className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</figcaption>
      <ol className="mt-4 space-y-1">
        {rows.map((r) => {
          const pct = Math.max(r.value > 0 ? 1.5 : 0, (r.value / max) * 100);
          const on = active === r.key;
          return (
            <li
              key={r.key}
              tabIndex={0}
              aria-label={`${r.label}: ${r.valueText} ${unit}${r.detail ? `. ${r.detail}` : ''}`}
              onMouseEnter={() => setActive(r.key)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(r.key)}
              onBlur={() => setActive(null)}
              className={`relative grid grid-cols-[minmax(0,7.5rem)_1fr_auto] items-center gap-3 rounded-lg px-2 py-1.5 outline-none transition-colors duration-150 sm:grid-cols-[minmax(0,14rem)_1fr_auto] ${on ? 'bg-slate-50 dark:bg-slate-800/60' : ''}`}
            >
              <span className="truncate text-sm text-slate-700 dark:text-slate-300" title={r.label}>{r.label}</span>
              <span className="h-3 overflow-hidden" aria-hidden="true">
                <span
                  className={`block h-full rounded-r transition-[width,background-color] duration-300 ${on ? 'bg-brand-800 dark:bg-brand-300' : 'bg-brand-600 dark:bg-brand-400'}`}
                  style={{ width: `${pct}%` }}
                />
              </span>
              <span className="w-12 text-right text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">{r.valueText}</span>
              {on && r.detail && (
                <span role="tooltip" className="pointer-events-none absolute left-2 top-full z-10 mt-1 max-w-xs rounded-lg bg-slate-900 px-3 py-2 text-xs text-white shadow-lg dark:bg-slate-100 dark:text-slate-900">
                  <strong className="block font-semibold">{r.label}</strong>
                  {r.detail}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </figure>
  );
}

/** Contenedor de tabla con desplazamiento horizontal en pantallas angostas. */
export function ReportTable({ caption, minWidth = 720, loading, head, children }) {
  return (
    <div className={`overflow-x-auto rounded-xl bg-white shadow-sm ring-1 ring-slate-200 transition-opacity duration-150 dark:bg-slate-900 dark:ring-slate-800 ${loading ? 'opacity-60' : ''}`} aria-busy={loading || undefined}>
      <table className="w-full text-left text-sm" style={{ minWidth }}>
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
          <tr>{head}</tr>
        </thead>
        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">{children}</tbody>
      </table>
    </div>
  );
}

export const th = 'px-4 py-3';
export const td = 'px-4 py-3';
export const tdNum = 'px-4 py-3 text-right tabular-nums';

/** Descarga las filas del reporte como CSV (separador ";", abre bien en Excel). */
export function CsvButton({ filename, rows, columns, disabled }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => downloadText(filename, toCsv(rows, columns))}
      className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm ring-1 ring-slate-300 transition-colors duration-150 hover:bg-slate-50 hover:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700 dark:hover:bg-slate-800"
    >
      <Icon name="download" className="h-5 w-5" />
      Descargar CSV
    </button>
  );
}
