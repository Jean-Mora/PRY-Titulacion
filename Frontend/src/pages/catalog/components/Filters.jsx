import { useEffect, useId, useState } from 'react';
import Icon from '../../../components/Icon.jsx';

export const SORT_OPTIONS = [
  { value: '', label: 'Relevancia' },
  { value: 'nombre', label: 'Nombre (A–Z)' },
  { value: 'precio-asc', label: 'Precio: menor a mayor' },
  { value: 'precio-desc', label: 'Precio: mayor a menor' },
  { value: 'recientes', label: 'Más nuevos' },
];

const TAGS = [
  { value: 'nuevo', label: 'Nuevo' },
  { value: 'oferta', label: 'Oferta' },
];

const MONEY = /^\d+(\.\d{1,2})?$/;
const cleanMoney = (v) => {
  const t = String(v ?? '').trim().replace(',', '.');
  return MONEY.test(t) ? t : '';
};

const field =
  'block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:ring-brand-900';
const legend = 'mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400';

/**
 * Filtros del catálogo: categoría, rango de precio, etiquetas, solo
 * disponibles. El rango de precio se aplica al salir del campo o con Enter,
 * no en cada tecla. value = { category, min, max, tag, available }.
 */
export default function Filters({ categories, value, onCategory, onChange }) {
  const id = useId();
  const [min, setMin] = useState(value.min);
  const [max, setMax] = useState(value.max);
  useEffect(() => setMin(value.min), [value.min]);
  useEffect(() => setMax(value.max), [value.max]);

  const applyPrice = () => {
    let a = cleanMoney(min);
    let b = cleanMoney(max);
    if (a && b && Number(a) > Number(b)) [a, b] = [b, a];
    setMin(a);
    setMax(b);
    if (a !== value.min || b !== value.max) onChange({ min: a, max: b });
  };
  const onPriceKey = (e) => e.key === 'Enter' && (e.preventDefault(), applyPrice());

  return (
    <div className="space-y-6">
      <fieldset>
        <legend className={legend}>Categoría</legend>
        <ul className="space-y-0.5">
          {[{ slug: '', name: 'Todas' }, ...categories].map((c) => {
            const on = (value.category || '') === c.slug;
            return (
              <li key={c.slug || 'todas'}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => onCategory(c.slug)}
                  className={`flex min-h-10 w-full items-center justify-between rounded-lg px-3 text-left text-sm transition-colors duration-150 ${
                    on
                      ? 'bg-brand-50 font-semibold text-brand-800 dark:bg-brand-950 dark:text-brand-200'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{c.name}</span>
                  {on && <Icon name="check" className="h-4 w-4" strokeWidth={2.25} />}
                </button>
              </li>
            );
          })}
        </ul>
      </fieldset>

      <fieldset>
        <legend className={legend}>Precio (USD)</legend>
        <div className="flex items-center gap-2">
          <label htmlFor={`${id}-min`} className="sr-only">Precio mínimo</label>
          <input id={`${id}-min`} inputMode="decimal" placeholder="Mín." value={min} onChange={(e) => setMin(e.target.value)} onBlur={applyPrice} onKeyDown={onPriceKey} className={field} />
          <span aria-hidden="true" className="text-slate-400">–</span>
          <label htmlFor={`${id}-max`} className="sr-only">Precio máximo</label>
          <input id={`${id}-max`} inputMode="decimal" placeholder="Máx." value={max} onChange={(e) => setMax(e.target.value)} onBlur={applyPrice} onKeyDown={onPriceKey} className={field} />
        </div>
      </fieldset>

      <fieldset>
        <legend className={legend}>Etiquetas</legend>
        <div className="flex flex-wrap gap-2">
          {TAGS.map((t) => {
            const on = value.tag === t.value;
            return (
              <button
                key={t.value}
                type="button"
                aria-pressed={on}
                onClick={() => onChange({ tag: on ? '' : t.value })}
                className={`min-h-10 rounded-full px-4 text-sm font-semibold ring-1 transition-colors duration-150 ${
                  on
                    ? 'bg-brand-700 text-white ring-brand-700'
                    : 'bg-white text-slate-700 ring-slate-300 hover:ring-brand-500 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </fieldset>

      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-slate-700 dark:text-slate-300">
        <input
          type="checkbox"
          checked={value.available}
          onChange={(e) => onChange({ available: e.target.checked })}
          className="h-5 w-5 rounded accent-brand-700"
        />
        Solo con stock disponible
      </label>
    </div>
  );
}
