import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { getCatalogProduct } from '../../api/catalog.js';
import { useFetch } from '../../hooks/useFetch.js';
import { useStockLive } from '../../hooks/useStockLive.js';
import { formatUSD } from '../../utils/format.js';
import { STORE_WHATSAPP, productInquiryText, productShareText, whatsappLink } from '../../utils/whatsapp.js';
import Alert from '../../components/Alert.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import Icon from '../../components/Icon.jsx';
import Spinner from '../../components/Spinner.jsx';
import { ProductTags } from './components/ProductCard.jsx';
import { AVAILABILITY, applyCatalogStock, availability } from './components/availability.js';

/** Variante inicial: la única, o la primera con stock. */
function initialVariant(product) {
  if (!product?.variants?.length) return '';
  const firstAvailable = product.variants.find((v) => availability(v) !== 'agotado');
  return String((firstAvailable ?? product.variants[0])._id);
}

/**
 * /producto/:slug — detalle público (Arquitectura §5): selector de variante,
 * stock en vivo y botón "Consultar por WhatsApp" con el nombre del producto
 * (y la variante elegida) ya escrito. También se puede compartir.
 */
export default function ProductDetailPage() {
  const { slug } = useParams();
  const { data: product, error, setData } = useFetch((signal) => getCatalogProduct(slug, { signal }), [slug]);
  const [variantId, setVariantId] = useState('');
  const [shared, setShared] = useState('');

  // Al cambiar de producto se vuelve a la variante inicial.
  useEffect(() => setVariantId(''), [slug]);
  // La elección inicial se fija al cargar: si luego se agota en vivo, la
  // selección no salta sola a otra variante.
  useEffect(() => {
    if (product && !variantId) setVariantId(initialVariant(product));
  }, [product, variantId]);
  useEffect(() => {
    if (product) document.title = `${product.name} · Papelería Jean-Fabri`;
  }, [product]);

  useStockLive({ onUpdate: (u) => setData((p) => applyCatalogStock(p, u)) });

  if (error) {
    if (error.status === 404) {
      return (
        <EmptyState
          icon="search"
          title="Este producto no está disponible"
          description="Puede que ya no lo tengamos o que el enlace haya cambiado. Mira el resto del catálogo."
          action={
            <Link to="/" className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-brand-700 hover:underline dark:text-brand-400">
              <Icon name="arrowLeft" className="h-4 w-4" />
              Ver el catálogo
            </Link>
          }
        />
      );
    }
    return <Alert>{error.message}</Alert>;
  }
  if (!product) return <Spinner label="Cargando producto…" />;

  const variants = product.variants ?? [];
  const selectedId = variantId || initialVariant(product);
  const variant = variants.find((v) => String(v._id) === selectedId) ?? null;
  const showVariants = variants.length > 1;
  const current = variant ?? product;
  const state = availability(current);
  const look = AVAILABILITY[state];
  const url = typeof window !== 'undefined' ? window.location.href : '';

  const share = async () => {
    const text = productShareText(product, url);
    if (navigator.share) {
      try {
        await navigator.share({ title: product.name, text, url });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    window.open(whatsappLink(text, ''), '_blank', 'noopener,noreferrer');
    setShared('Se abrió WhatsApp para compartir el producto.');
  };

  return (
    <article className="animate-fade-in">
      <nav aria-label="Ruta" className="mb-4 text-sm text-slate-500 dark:text-slate-400">
        <Link to="/" className="hover:text-brand-700 hover:underline dark:hover:text-brand-300">Catálogo</Link>
        {product.category && (
          <>
            <span aria-hidden="true"> / </span>
            <Link to={`/categoria/${product.category.slug}`} className="hover:text-brand-700 hover:underline dark:hover:text-brand-300">
              {product.category.name}
            </Link>
          </>
        )}
        <span aria-hidden="true"> / </span>
        <span aria-current="page" className="text-slate-700 dark:text-slate-300">{product.name}</span>
      </nav>

      <div className="grid gap-6 md:grid-cols-2 md:gap-10">
        <div className="relative aspect-square overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
          {/* La imagen principal de la página se pide con prioridad alta. */}
          {product.imageUrl ? (
            <img src={product.imageUrl} alt={product.name} fetchPriority="high" decoding="async" className="h-full w-full object-cover" />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-slate-300 dark:text-slate-600">
              <Icon name="box" className="h-20 w-20" strokeWidth={1} />
            </span>
          )}
          <ProductTags product={product} className="absolute left-3 top-3" />
        </div>

        <div className="flex flex-col gap-5">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl dark:text-slate-100">{product.name}</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">SKU {current.sku ?? product.sku}</p>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <p className="font-heading text-3xl font-bold tabular-nums text-slate-900 dark:text-slate-100">{formatUSD(product.price)}</p>
            <p role="status" aria-live="polite" className={`inline-flex items-center gap-1.5 text-sm font-semibold ${look.className}`}>
              <Icon name={look.icon} className="h-4 w-4" strokeWidth={2.25} />
              {look.label}
              {showVariants && variant ? <span className="font-normal text-slate-500 dark:text-slate-400"> · {variant.label}</span> : null}
            </p>
          </div>

          {showVariants && (
            <fieldset>
              <legend className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-300">Elige una opción</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {variants.map((v) => {
                  const selected = String(v._id) === selectedId;
                  const vState = availability(v);
                  return (
                    <label
                      key={v._id}
                      className={`flex min-h-14 cursor-pointer flex-col justify-center rounded-lg px-3 py-2 ring-1 transition-colors duration-150 ${
                        selected
                          ? 'bg-brand-50 ring-2 ring-brand-600 dark:bg-brand-950 dark:ring-brand-400'
                          : 'bg-white ring-slate-300 hover:ring-brand-500 dark:bg-slate-900 dark:ring-slate-700'
                      }`}
                    >
                      <input
                        type="radio"
                        name="variante"
                        value={v._id}
                        checked={selected}
                        onChange={() => setVariantId(String(v._id))}
                        className="sr-only"
                      />
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{v.label}</span>
                      <span className={`text-xs font-semibold ${AVAILABILITY[vState].className}`}>{AVAILABILITY[vState].label}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            {STORE_WHATSAPP ? (
              <a
                href={whatsappLink(productInquiryText(product, showVariants ? variant : null, url))}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-lg bg-green-600 px-5 text-base font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-green-700"
              >
                <Icon name="whatsapp" className="h-5 w-5" />
                Consultar por WhatsApp
              </a>
            ) : (
              <p className="flex-1 rounded-lg bg-slate-100 px-4 py-3 text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                Consúltalo en el local de la papelería.
              </p>
            )}
            <button
              type="button"
              onClick={share}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-white px-5 font-semibold text-slate-700 shadow-sm ring-1 ring-slate-300 transition-colors duration-150 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700 dark:hover:bg-slate-800"
            >
              <Icon name="arrowRight" className="h-5 w-5" />
              Compartir
            </button>
          </div>
          {shared && <p role="status" className="text-sm text-slate-500 dark:text-slate-400">{shared}</p>}

          {state === 'agotado' && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
              Ahora no hay stock{showVariants && variant ? ` de ${variant.label}` : ''}. Escríbenos y te avisamos cuando llegue.
            </p>
          )}

          {product.description && (
            <section aria-labelledby="desc-title" className="border-t border-slate-200 pt-5 dark:border-slate-800">
              <h2 id="desc-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">Descripción</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700 dark:text-slate-300">{product.description}</p>
            </section>
          )}
        </div>
      </div>
    </article>
  );
}
