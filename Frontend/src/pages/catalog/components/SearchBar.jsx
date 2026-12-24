import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useDebounce } from '../../../hooks/useDebounce.js';
import Icon from '../../../components/Icon.jsx';

const isCatalogPath = (path) => path === '/' || path.startsWith('/categoria/');

/**
 * Buscador del encabezado público. Espera 300 ms tras la última tecla
 * (Arquitectura §5) y deja la búsqueda en la URL (?q=), así el enlace se
 * puede compartir. Desde el detalle de un producto lleva al catálogo.
 */
export default function SearchBar() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const urlQ = params.get('q') ?? '';
  const [text, setText] = useState(urlQ);
  const q = useDebounce(text.trim(), 300);
  const typed = useRef(false);

  // Si la URL cambia por otro lado (quitar filtros, atrás), el cuadro la sigue.
  useEffect(() => {
    if (!typed.current) setText(urlQ);
  }, [urlQ]);

  useEffect(() => {
    if (!typed.current || q === urlQ) return;
    typed.current = false;
    if (isCatalogPath(location.pathname)) {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (q) next.set('q', q);
          else next.delete('q');
          next.delete('pagina');
          return next;
        },
        { replace: true },
      );
    } else if (q) {
      navigate(`/?q=${encodeURIComponent(q)}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const submit = (e) => {
    e.preventDefault();
    const value = text.trim();
    if (!isCatalogPath(location.pathname) && value) navigate(`/?q=${encodeURIComponent(value)}`);
  };

  return (
    <form role="search" className="order-last w-full sm:order-none sm:flex-1" onSubmit={submit}>
      <label htmlFor="catalog-search" className="sr-only">
        Buscar productos
      </label>
      <div className="relative">
        <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          id="catalog-search"
          type="search"
          autoComplete="off"
          enterKeyHint="search"
          placeholder="Buscar cuadernos, esferos, marcas…"
          value={text}
          onChange={(e) => {
            typed.current = true;
            setText(e.target.value);
          }}
          className="h-11 w-full rounded-full border border-slate-300 bg-slate-50 pl-10 pr-4 text-sm transition-colors duration-150 placeholder:text-slate-400 focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100 dark:border-slate-700 dark:bg-slate-800 dark:placeholder:text-slate-500 dark:focus:bg-slate-900 dark:focus:ring-brand-900"
        />
      </div>
    </form>
  );
}
