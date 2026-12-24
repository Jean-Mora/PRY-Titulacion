import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { listCatalog } from '../../api/catalog.js';
import { listCategories } from '../../api/categories.js';
import { useFetch } from '../../hooks/useFetch.js';
import { useStockLive } from '../../hooks/useStockLive.js';
import { formatUSD } from '../../utils/format.js';
import { STORE_WHATSAPP, whatsappLink } from '../../utils/whatsapp.js';
import Alert from '../../components/Alert.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import Icon from '../../components/Icon.jsx';
import Pagination from '../../components/Pagination.jsx';
import Filters, { SORT_OPTIONS } from './components/Filters.jsx';
import ProductGrid, { ProductGridSkeleton } from './components/ProductGrid.jsx';
import { applyCatalogStock } from './components/availability.js';

const PAGE_SIZE = 24;

const HIGHLIGHTS = [
  { icon: 'check', title: 'Stock en vivo', text: 'Consulta la disponibilidad real antes de venir.' },
  { icon: 'tag', title: 'Precio unitario y por docena', text: 'Para padres de familia, docentes y oficinas.' },
  { icon: 'whatsapp', title: 'Cotiza tu lista por WhatsApp', text: 'Arma tu lista de útiles y te la cotizamos.' },
];

const TAG_LABELS = { nuevo: 'Nuevo', oferta: 'Oferta' };

/**
 * Catálogo público (/ y /categoria/:slug) — incremento 4.
 *
 * - Cuadrícula de 2 columnas en celular y 4 en escritorio, con etiquetas
 *   Nuevo / Oferta / Últimas unidades y disponibilidad (Arquitectura §5).
 * - Búsqueda (encabezado, 300 ms) y filtros GUARDADOS EN LA URL para poder
 *   compartir el enlace: ?q=&min=&max=&etiqueta=&disponibles=1&orden=&pagina=
 *   La categoría va en la ruta (/categoria/:slug).
 * - Stock en vivo: stock:updated cambia la tarjeta sin volver a pedir la lista.
 * - Sin búsqueda ni filtros, la portada presenta la papelería arriba.
 */
export default function CatalogPage() {
  const { slug = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [filtersOpen, setFiltersOpen] = useState(false);

  const q = params.get('q') ?? '';
  const min = params.get('min') ?? '';
  const max = params.get('max') ?? '';
  const tag = params.get('etiqueta') ?? '';
  const available = params.get('disponibles') === '1';
  const sort = params.get('orden') ?? '';
  const page = Number(params.get('pagina')) || 1;

  const filtering = Boolean(q || min || max || tag || available);
  const showHero = !slug && !filtering && page === 1 && !sort;

  const update = (changes) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(changes)) {
          if (v === '' || v === false || v === undefined || v === null || (k === 'pagina' && v === 1)) next.delete(k);
          else next.set(k, v === true ? '1' : String(v));
        }
        if (!('pagina' in changes)) next.delete('pagina');
        return next;
      },
      { replace: true },
    );

  const goCategory = (categorySlug) => {
    const next = new URLSearchParams(params);
    next.delete('pagina');
    const qs = next.toString();
    navigate(`${categorySlug ? `/categoria/${categorySlug}` : '/'}${qs ? `?${qs}` : ''}`);
    setFiltersOpen(false);
  };

  const { data: categories } = useFetch((signal) => listCategories({ signal }), []);
  const { data, error, loading, reload, setData } = useFetch(
    (signal) =>
      listCatalog(
        { q, category: slug, minPrice: min, maxPrice: max, tag, available: available ? 'true' : '', sort, page, limit: PAGE_SIZE },
        { signal },
      ),
    [q, slug, min, max, tag, available, sort, page],
  );

  useStockLive({
    onUpdate: (u) => setData((d) => (d ? { ...d, items: d.items.map((p) => applyCatalogStock(p, u)) } : d)),
  });

  const category = data?.category ?? (categories ?? []).find((c) => c.slug === slug) ?? null;
  const heading = slug ? category?.name ?? 'Categoría' : q ? `Resultados para “${q}”` : 'Todos los productos';

  useEffect(() => {
    document.title = slug && category ? `${category.name} · Papelería Jean-Fabri` : q ? `${q} · Papelería Jean-Fabri` : 'Papelería Jean-Fabri';
  }, [slug, category, q]);

  if (error?.status === 404 && slug) {
    return (
      <EmptyState
        icon="folder"
        title="Categoría no encontrada"
        description="Puede que el enlace sea antiguo o la categoría ya no exista."
        action={
          <Link to="/" className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-brand-700 hover:underline dark:text-brand-400">
            <Icon name="arrowLeft" className="h-4 w-4" />
            Ver todo el catálogo
          </Link>
        }
      />
    );
  }

  const chips = [
    q && { key: 'q', label: `“${q}”`, clear: { q: '' } },
    (min || max) && { key: 'precio', label: `${min ? formatUSD(min) : '$0'} – ${max ? formatUSD(max) : 'más'}`, clear: { min: '', max: '' } },
    tag && { key: 'tag', label: TAG_LABELS[tag] ?? tag, clear: { etiqueta: '' } },
    available && { key: 'disp', label: 'Con stock', clear: { disponibles: '' } },
  ].filter(Boolean);

  const filters = (
    <Filters
      categories={categories ?? []}
      value={{ category: slug, min, max, tag, available }}
      onCategory={goCategory}
      onChange={(c) => update({ ...('min' in c ? { min: c.min, max: c.max } : {}), ...('tag' in c ? { etiqueta: c.tag } : {}), ...('available' in c ? { disponibles: c.available } : {}) })}
    />
  );

  return (
    <div className="animate-fade-in">
      {showHero && <Hero />}

      <section aria-labelledby="catalogo-title" className={showHero ? 'mt-10' : ''} id="catalogo">
        {slug && (
          <nav aria-label="Ruta" className="mb-2 text-sm text-slate-500 dark:text-slate-400">
            <Link to="/" className="hover:text-brand-700 hover:underline dark:hover:text-brand-300">Catálogo</Link>
            <span aria-hidden="true"> / </span>
            <span aria-current="page" className="text-slate-700 dark:text-slate-300">{category?.name ?? slug}</span>
          </nav>
        )}

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 id="catalogo-title" className="text-2xl font-bold text-slate-900 sm:text-3xl dark:text-slate-100">{heading}</h1>
            {slug && category?.description && <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{category.description}</p>}
            {data && (
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400" aria-live="polite">
                {data.total} producto{data.total === 1 ? '' : 's'}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-expanded={filtersOpen}
              aria-controls="filtros-movil"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm ring-1 ring-slate-300 lg:hidden dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700"
            >
              <Icon name="menu" className="h-4 w-4" />
              Filtros{chips.length ? ` (${chips.length})` : ''}
            </button>
            <label htmlFor="orden" className="sr-only">Ordenar por</label>
            <select
              id="orden"
              value={sort}
              onChange={(e) => update({ orden: e.target.value })}
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              {SORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
        </div>

        {chips.length > 0 && (
          <ul className="mt-3 flex flex-wrap items-center gap-2" aria-label="Filtros activos">
            {chips.map((c) => (
              <li key={c.key}>
                <button
                  type="button"
                  onClick={() => update(c.clear)}
                  aria-label={`Quitar filtro ${c.label}`}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-brand-50 px-3 text-sm font-semibold text-brand-800 ring-1 ring-brand-200 hover:bg-brand-100 dark:bg-brand-950 dark:text-brand-200 dark:ring-brand-900"
                >
                  {c.label}
                  <Icon name="close" className="h-3.5 w-3.5" strokeWidth={2.5} />
                </button>
              </li>
            ))}
            <li>
              <button type="button" onClick={() => update({ q: '', min: '', max: '', etiqueta: '', disponibles: '' })} className="min-h-9 px-2 text-sm font-semibold text-slate-600 underline underline-offset-2 dark:text-slate-300">
                Quitar todo
              </button>
            </li>
          </ul>
        )}

        {filtersOpen && (
          <div id="filtros-movil" className="mt-4 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 lg:hidden dark:bg-slate-900 dark:ring-slate-800">
            {filters}
          </div>
        )}

        <div className="mt-6 grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
          <aside aria-label="Filtros" className="hidden lg:block">{filters}</aside>

          <div className="min-w-0">
            {error ? (
              <Alert>
                {error.message}{' '}
                <button type="button" className="font-semibold underline underline-offset-2" onClick={reload}>Reintentar</button>
              </Alert>
            ) : !data ? (
              <ProductGridSkeleton />
            ) : data.items.length === 0 ? (
              <EmptyState
                icon="search"
                title={filtering ? 'No encontramos productos con esos filtros' : 'Aún no hay productos aquí'}
                description={
                  filtering
                    ? 'Prueba con otra palabra, quita algún filtro o escríbenos: si no está en el catálogo, quizá lo tengamos en el local.'
                    : 'Muy pronto habrá productos en esta sección.'
                }
                action={
                  STORE_WHATSAPP && filtering ? (
                    <a
                      href={whatsappLink(`Hola, Papelería Jean-Fabri. ¿Tienen ${q || 'este producto'}?`)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-green-600 px-5 font-semibold text-white hover:bg-green-700"
                    >
                      <Icon name="whatsapp" className="h-5 w-5" />
                      Preguntar por WhatsApp
                    </a>
                  ) : undefined
                }
              />
            ) : (
              <>
                <ProductGrid items={data.items} busy={loading} />
                <div className="mt-6">
                  <Pagination page={data.page} pages={data.pages} total={data.total} onChange={(p) => { update({ pagina: p }); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
                </div>
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

/** Portada: presentación de la papelería (solo sin búsqueda ni filtros). */
function Hero() {
  return (
    <>
      <section className="relative overflow-hidden rounded-2xl bg-brand-700 px-6 py-10 text-white sm:px-10 sm:py-12 dark:bg-brand-900">
        <div aria-hidden="true" className="absolute -right-10 -top-10 h-48 w-48 rounded-full bg-accent-400/20" />
        <div aria-hidden="true" className="absolute -bottom-16 right-24 h-40 w-40 rounded-full bg-white/10" />
        <div className="relative max-w-xl">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-accent-300">
            <Icon name="sparkles" className="h-3.5 w-3.5" />
            Temporada escolar
          </p>
          <p className="mt-4 font-heading text-3xl font-bold leading-tight sm:text-4xl">Todo para la escuela y la oficina, en un solo lugar</p>
          <p className="mt-3 text-base leading-relaxed text-brand-100 sm:text-lg">
            Cuadernos, escritura, arte, archivo y bazar con precios accesibles. Consulta el catálogo y la disponibilidad sin salir de casa.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a
              href="#catalogo"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-white px-5 font-semibold text-brand-800 shadow-sm transition-colors duration-150 hover:bg-brand-50"
            >
              Ver productos
              <Icon name="arrowRight" className="h-4 w-4" />
            </a>
            {STORE_WHATSAPP && (
              <a
                href={whatsappLink('Hola, Papelería Jean-Fabri. Quisiera cotizar mi lista de útiles.')}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-green-600 px-5 font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-green-700"
              >
                <Icon name="whatsapp" className="h-5 w-5" />
                Cotizar por WhatsApp
              </a>
            )}
          </div>
        </div>
      </section>

      <ul className="mt-6 grid gap-3 sm:grid-cols-3">
        {HIGHLIGHTS.map((h) => (
          <li key={h.title} className="flex items-start gap-3 rounded-xl bg-white p-4 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent-100 text-accent-600 dark:bg-accent-500/15 dark:text-accent-300">
              <Icon name={h.icon} className="h-5 w-5" />
            </span>
            <div>
              <p className="font-semibold text-slate-900 dark:text-slate-100">{h.title}</p>
              <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">{h.text}</p>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
