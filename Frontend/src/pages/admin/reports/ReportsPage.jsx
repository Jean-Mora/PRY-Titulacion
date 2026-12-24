import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { listCategories } from '../../../api/categories.js';
import { REPORT_TYPES, getReport } from '../../../api/reports.js';
import { useFetch } from '../../../hooks/useFetch.js';
import { PERIODS, formatRange, resolvePeriod, todayEC } from '../../../utils/reports.js';
import Alert from '../../../components/Alert.jsx';
import Icon from '../../../components/Icon.jsx';
import Input from '../../../components/Input.jsx';
import Select from '../../../components/Select.jsx';
import Spinner from '../../../components/Spinner.jsx';
import ConversionReport from './ConversionReport.jsx';
import LowStockReport from './LowStockReport.jsx';
import NoSalesReport from './NoSalesReport.jsx';
import TopSellersReport from './TopSellersReport.jsx';

/**
 * Qué filtros usa cada reporte:
 *  period   → ?periodo=7|30|90|rango (&desde&hasta con "rango")
 *  category → ?categoria=<id>
 *  days     → ?dias= (sin movimiento)
 */
const REPORTS = {
  'mas-vendidos': { label: 'Más vendidos', icon: 'trending', period: true, category: true, Component: TopSellersReport, intro: 'Qué se vende más y cuántos días alcanza el stock a ese ritmo.' },
  'stock-minimo': { label: 'Stock mínimo', icon: 'warning', category: true, Component: LowStockReport, intro: 'Estado actual: variantes en o bajo su mínimo y cuánto reponer.' },
  'sin-movimiento': { label: 'Sin movimiento', icon: 'box', days: true, category: true, Component: NoSalesReport, intro: 'Productos con stock que no se venden: dinero parado en la percha.' },
  conversion: { label: 'Cotizaciones', icon: 'chat', period: true, Component: ConversionReport, intro: 'Cuántas cotizaciones terminan en venta y en cuánto tiempo.' },
};

const DAYS_OPTIONS = [30, 60, 90, 180, 365].map((d) => ({ value: String(d), label: `${d} días` }));
const TOP_LIMIT = 20;

/**
 * /admin/reportes (solo admin): los cuatro reportes del plan en pestañas.
 * El reporte elegido y sus filtros quedan en la URL (?reporte=&periodo=&desde=
 * &hasta=&categoria=&dias=), así un enlace abre el mismo reporte.
 */
export default function ReportsPage() {
  const [params, setParams] = useSearchParams();
  const type = REPORT_TYPES.includes(params.get('reporte')) ? params.get('reporte') : 'mas-vendidos';
  const report = REPORTS[type];
  const today = todayEC();
  const period = resolvePeriod({ periodo: params.get('periodo'), desde: params.get('desde'), hasta: params.get('hasta') }, today);
  const categoryId = params.get('categoria') ?? '';
  const days = DAYS_OPTIONS.some((o) => o.value === params.get('dias')) ? params.get('dias') : '30';
  // Rango a medias: los campos muestran lo elegido mientras el reporte sigue con 30 días.
  const rangeDraft = { from: params.get('desde') ?? '', to: params.get('hasta') ?? '' };

  const update = (changes) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(changes)) {
          if (v === '' || v === undefined || v === null) next.delete(k);
          else next.set(k, String(v));
        }
        return next;
      },
      { replace: true },
    );

  const query = useMemo(() => {
    const q = {};
    if (report.period) Object.assign(q, { from: period.from, to: period.to });
    if (report.category) q.categoryId = categoryId;
    if (report.days) q.days = days;
    if (type === 'mas-vendidos') q.limit = TOP_LIMIT;
    return q;
  }, [type, report, period.from, period.to, categoryId, days]);

  const { data, error, loading, reload } = useFetch(
    // Se guarda el tipo con los datos: al cambiar de pestaña, los datos del
    // reporte anterior no se pintan con el componente del nuevo.
    (signal) => getReport(type, query, { signal }).then((result) => ({ type, result })),
    [type, JSON.stringify(query)],
  );
  const categories = useFetch((signal) => listCategories({ signal }), []);
  const categoryOptions = (categories.data ?? []).map((c) => ({ value: c._id, label: c.name }));

  const { Component } = report;
  const ready = data?.type === type ? data.result : null;

  return (
    <div className="mx-auto max-w-6xl animate-fade-in">
      <header>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Reportes</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Datos calculados en el momento a partir de las ventas, el inventario y las cotizaciones.</p>
      </header>

      <div role="tablist" aria-label="Reporte" className="mt-6 flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
        {REPORT_TYPES.map((id) => {
          const on = id === type;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={on}
              aria-controls="panel-reporte"
              onClick={() => update({ reporte: id === 'mas-vendidos' ? '' : id })}
              className={`-mb-px inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-semibold transition-colors duration-150 sm:px-4 ${
                on
                  ? 'border-brand-700 text-brand-800 dark:border-brand-400 dark:text-brand-300'
                  : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <Icon name={REPORTS[id].icon} className="h-4 w-4" />
              {REPORTS[id].label}
            </button>
          );
        })}
      </div>

      <section id="panel-reporte" role="tabpanel" aria-labelledby={`tab-${type}`} className="mt-4">
        <p className="text-sm text-slate-600 dark:text-slate-400">{report.intro}</p>

        <div className="mt-4 flex flex-wrap items-end gap-3">
          {report.period && (
            <>
              <div role="group" aria-label="Período" className="flex flex-wrap gap-2">
                {PERIODS.map((p) => {
                  const on = p.id === period.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        p.id === 'rango'
                          ? update({ periodo: 'rango', desde: rangeDraft.from || period.from, hasta: rangeDraft.to || period.to })
                          : update({ periodo: p.id === '30' ? '' : p.id, desde: '', hasta: '' })
                      }
                      className={`min-h-11 rounded-full px-4 text-sm font-semibold ring-1 transition-colors duration-150 ${
                        on
                          ? 'bg-brand-700 text-white ring-brand-700'
                          : 'bg-white text-slate-700 ring-slate-300 hover:ring-brand-500 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
              {period.id === 'rango' && (
                <>
                  <Input label="Desde" type="date" className="w-44" value={rangeDraft.from} max={rangeDraft.to || today} onChange={(e) => update({ desde: e.target.value })} />
                  <Input label="Hasta" type="date" className="w-44" value={rangeDraft.to} min={rangeDraft.from || undefined} max={today} onChange={(e) => update({ hasta: e.target.value })} />
                </>
              )}
            </>
          )}
          {report.days && (
            <Select label="Sin ventas en los últimos" className="w-52" options={DAYS_OPTIONS} value={days} onChange={(e) => update({ dias: e.target.value === '30' ? '' : e.target.value })} />
          )}
          {report.category && (
            <Select label="Categoría" className="w-56" placeholder="Todas" options={categoryOptions} value={categoryId} onChange={(e) => update({ categoria: e.target.value })} />
          )}
        </div>

        {report.period && (
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400" aria-live="polite">
            Período: {formatRange(period.from, period.to)}
            {period.id === 'rango' && (rangeDraft.from > rangeDraft.to || !rangeDraft.from || !rangeDraft.to) ? ' (completa el rango: mientras tanto se muestran los últimos 30 días)' : ''}
          </p>
        )}

        <div className="mt-4">
          {error ? (
            <Alert>
              {error.message}{' '}
              <button type="button" className="font-semibold underline underline-offset-2" onClick={reload}>Reintentar</button>
            </Alert>
          ) : !ready ? (
            <Spinner label="Calculando el reporte…" />
          ) : (
            <Component data={ready} loading={loading} />
          )}
        </div>
      </section>
    </div>
  );
}

