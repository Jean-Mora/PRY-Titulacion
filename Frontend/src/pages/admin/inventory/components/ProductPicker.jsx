import { useEffect, useId, useState } from 'react';
import { listProducts } from '../../../../api/products.js';
import { useDebounce } from '../../../../hooks/useDebounce.js';
import { formatUSD } from '../../../../utils/format.js';
import { formatStock } from '../../../../utils/movements.js';
import Icon from '../../../../components/Icon.jsx';
import Spinner from '../../../../components/Spinner.jsx';

const LIMIT = 8;

/**
 * Buscador de productos por nombre o SKU (también SKU de variante) para la
 * venta rápida y los movimientos. Espera 300 ms tras la última tecla.
 *
 * - Enter elige el primer resultado (útil con lector de código de barras,
 *   que escribe el SKU y manda Enter).
 * - Flechas arriba/abajo recorren la lista (patrón combobox de ARIA).
 * - onSelect(product, matchedVariantId): si el texto es exactamente el SKU de
 *   una variante, se indica cuál para preseleccionarla.
 */
export default function ProductPicker({ onSelect, label = 'Buscar producto', autoFocus = false, onlyActive = true }) {
  const id = useId();
  const [text, setText] = useState('');
  const q = useDebounce(text.trim(), 300);
  const [state, setState] = useState({ items: [], loading: false, error: '' });
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (!q) {
      setState({ items: [], loading: false, error: '' });
      return undefined;
    }
    const controller = new AbortController();
    setState((s) => ({ ...s, loading: true, error: '' }));
    listProducts({ q, limit: LIMIT, ...(onlyActive ? { active: 'true' } : {}) }, { signal: controller.signal })
      .then((data) => {
        setState({ items: data.items, loading: false, error: '' });
        setActive(0);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setState({ items: [], loading: false, error: err.message });
      });
    return () => controller.abort();
  }, [q, onlyActive]);

  const choose = (product) => {
    if (!product) return;
    const typed = text.trim().toUpperCase();
    const variant = product.variants?.find((v) => v.sku === typed);
    onSelect(product, variant?._id);
    // Solo se vacía el cuadro: si se vuelve a escribir lo mismo enseguida, los
    // resultados ya están (la búsqueda con espera no cambia y no se repite).
    setText('');
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, state.items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(state.items[active]);
    } else if (e.key === 'Escape') {
      setText('');
    }
  };

  const listId = `${id}-list`;
  const open = Boolean(text.trim()) && Boolean(q) && (state.items.length > 0 || (!state.loading && !state.error));

  return (
    <div className="relative">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
        {label}
      </label>
      <div className="relative">
        <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
        <input
          id={id}
          type="search"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && state.items[active] ? `${id}-opt-${active}` : undefined}
          autoComplete="off"
          autoFocus={autoFocus}
          placeholder="Nombre o SKU (puedes usar el lector de código)"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          className="block h-12 w-full rounded-lg border border-slate-300 bg-white pl-10 pr-10 text-base text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:ring-brand-900"
        />
        {state.loading && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2">
            <Spinner size="sm" label="Buscando" />
          </span>
        )}
      </div>
      {state.error && <p className="mt-1.5 text-sm text-red-600 dark:text-red-400">{state.error}</p>}

      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Resultados"
          className="absolute z-20 mt-1 max-h-80 w-full overflow-auto rounded-xl bg-white py-1 shadow-lg ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700"
        >
          {state.items.length === 0 ? (
            <li className="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">Sin resultados para “{q}”.</li>
          ) : (
            state.items.map((p, i) => (
              <li
                key={p._id}
                id={`${id}-opt-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(p)}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-center gap-3 px-4 py-2.5 ${i === active ? 'bg-brand-50 dark:bg-brand-950' : ''}`}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
                  {p.imageUrl ? <img src={p.imageUrl} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" /> : <Icon name="box" className="h-5 w-5 text-slate-400" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-slate-900 dark:text-slate-100">{p.name}</span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400">
                    {p.sku} · {formatUSD(p.price)}
                  </span>
                </span>
                <span className={`shrink-0 text-sm tabular-nums ${p.stock > 0 ? 'text-slate-600 dark:text-slate-300' : 'font-semibold text-red-600 dark:text-red-400'}`}>
                  {p.stock === 0 ? 'Agotado' : `${formatStock(p.stock)} u.`}
                </span>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
