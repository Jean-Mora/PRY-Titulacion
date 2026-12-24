import ProductCard from './ProductCard.jsx';

const GRID = 'grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4';

/** Cuadrícula del catálogo: 2 columnas en celular, 4 en escritorio (Arquitectura §5). */
export default function ProductGrid({ items, busy = false }) {
  return (
    <ul className={`${GRID} transition-opacity duration-150 ${busy ? 'opacity-60' : ''}`} aria-busy={busy || undefined}>
      {items.map((p) => (
        <li key={p._id}>
          <ProductCard product={p} />
        </li>
      ))}
    </ul>
  );
}

/** Esqueleto mientras carga: reserva el espacio de las tarjetas para que la página no salte. */
export function ProductGridSkeleton({ count = 8 }) {
  return (
    <ul className={GRID} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="overflow-hidden rounded-xl bg-white ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
          <div className="aspect-square animate-pulse bg-slate-100 dark:bg-slate-800" />
          <div className="space-y-2 p-4">
            <div className="h-3 w-1/3 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
            <div className="h-4 w-4/5 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
            <div className="h-5 w-1/4 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
          </div>
        </li>
      ))}
    </ul>
  );
}
