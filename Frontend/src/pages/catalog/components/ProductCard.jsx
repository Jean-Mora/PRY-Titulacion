import { Link } from 'react-router';
import { formatUSD } from '../../../utils/format.js';
import Icon from '../../../components/Icon.jsx';
import { AVAILABILITY, availability } from './availability.js';

/** Etiquetas visibles de la tarjeta: Nuevo, Oferta, Últimas unidades (Arquitectura §5). */
export function ProductTags({ product, className = '' }) {
  const state = availability(product);
  const tags = [];
  if (product.tags?.includes('nuevo')) tags.push({ key: 'nuevo', label: 'Nuevo', cls: 'bg-accent-400 text-slate-900' });
  if (product.tags?.includes('oferta')) tags.push({ key: 'oferta', label: 'Oferta', cls: 'bg-brand-700 text-white' });
  if (state === 'ultimas') tags.push({ key: 'ultimas', label: 'Últimas unidades', cls: 'bg-amber-500 text-slate-900' });
  if (tags.length === 0) return null;
  return (
    <ul className={`flex flex-wrap gap-1 ${className}`} aria-label="Etiquetas">
      {tags.map((t) => (
        <li key={t.key} className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide shadow-sm ${t.cls}`}>
          {t.label}
        </li>
      ))}
    </ul>
  );
}

/**
 * Tarjeta del catálogo: imagen, etiquetas, nombre, categoría, precio y
 * disponibilidad en vivo. Toda la tarjeta lleva al detalle.
 */
export default function ProductCard({ product }) {
  const state = availability(product);
  const look = AVAILABILITY[state];
  const out = state === 'agotado';

  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200 transition-shadow duration-150 hover:shadow-md hover:ring-brand-400 dark:bg-slate-900 dark:ring-slate-800 dark:hover:ring-brand-600">
      <div className="relative aspect-square bg-slate-100 dark:bg-slate-800">
        {product.imageUrl ? (
          <img
            src={product.imageUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${out ? 'opacity-60 grayscale' : ''}`}
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-slate-300 dark:text-slate-600">
            <Icon name="box" className="h-12 w-12" strokeWidth={1.25} />
          </span>
        )}
        <ProductTags product={product} className="absolute left-2 top-2" />
      </div>

      <div className="flex flex-1 flex-col gap-1 p-3 sm:p-4">
        {product.category?.name && <p className="text-xs text-slate-500 dark:text-slate-400">{product.category.name}</p>}
        <h3 className="line-clamp-2 font-sans text-sm font-semibold leading-snug text-slate-900 sm:text-base dark:text-slate-100">
          <Link to={`/producto/${product.slug}`} className="after:absolute after:inset-0 focus-visible:outline-none">
            {product.name}
          </Link>
        </h3>
        <div className="mt-auto flex flex-wrap items-end justify-between gap-x-2 gap-y-1 pt-2">
          <p className="font-heading text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">{formatUSD(product.price)}</p>
          <p className={`inline-flex items-center gap-1 text-xs font-semibold ${look.className}`}>
            <Icon name={look.icon} className="h-3.5 w-3.5" strokeWidth={2.25} />
            {look.label}
          </p>
        </div>
        {product.variantsCount > 1 && <p className="text-xs text-slate-500 dark:text-slate-400">{product.variantsCount} opciones</p>}
      </div>
    </article>
  );
}
