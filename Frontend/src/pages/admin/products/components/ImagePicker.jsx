import { useEffect, useRef, useState } from 'react';
import Button from '../../../../components/Button.jsx';
import Icon from '../../../../components/Icon.jsx';

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Mensaje de error si el archivo no sirve como imagen de producto, o '' si está bien. */
export function validateImage(file) {
  if (!IMAGE_TYPES.includes(file.type)) return 'La imagen debe ser JPG, PNG o WebP.';
  if (file.size > MAX_IMAGE_BYTES) return 'La imagen supera 5 MB.';
  return '';
}

/**
 * Selector de la imagen del producto con vista previa.
 * No sube nada: el formulario sube el archivo al guardar (el producto nuevo
 * necesita existir antes de tener imagen).
 *
 * value: { file: File|null, remove: boolean }; currentUrl: imagen guardada.
 */
export default function ImagePicker({ currentUrl, value, onChange, productName }) {
  const inputRef = useRef(null);
  const [error, setError] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');

  // URL temporal para ver el archivo elegido antes de subirlo.
  useEffect(() => {
    if (!value.file) {
      setPreviewUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(value.file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [value.file]);

  const shown = previewUrl || (value.remove ? '' : currentUrl);

  const choose = (file) => {
    const problem = validateImage(file);
    setError(problem);
    if (!problem) onChange({ file, remove: false });
  };

  return (
    <section aria-labelledby="imagen-title" className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
      <div className="border-b border-slate-200 px-5 py-3 dark:border-slate-800">
        <h2 id="imagen-title" className="font-semibold text-slate-900 dark:text-slate-100">Imagen</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">JPG, PNG o WebP de hasta 5 MB. Se verá en el catálogo.</p>
      </div>
      <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
        <div className="flex h-36 w-36 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-100 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
          {shown ? (
            <img src={shown} alt={productName ? `Imagen de ${productName}` : 'Imagen del producto'} className="h-full w-full object-cover" />
          ) : (
            <span className="flex flex-col items-center gap-1 text-xs text-slate-400 dark:text-slate-500">
              <Icon name="box" className="h-8 w-8" strokeWidth={1.5} />
              Sin imagen
            </span>
          )}
        </div>

        <div className="min-w-0">
          <label>
            <span className="sr-only">Imagen del producto</span>
            <input
              ref={inputRef}
              type="file"
              accept={IMAGE_TYPES.join(',')}
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) choose(file);
              }}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" icon="upload" onClick={() => inputRef.current?.click()}>
              {shown ? 'Cambiar imagen' : 'Elegir imagen'}
            </Button>
            {shown && (
              <Button
                variant="ghost"
                size="sm"
                icon="trash"
                className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40"
                onClick={() => {
                  setError('');
                  onChange({ file: null, remove: Boolean(currentUrl) });
                }}
              >
                Quitar
              </Button>
            )}
          </div>
          {value.file && <p className="mt-2 truncate text-xs text-slate-500 dark:text-slate-400">Nueva: {value.file.name} (se sube al guardar)</p>}
          {value.remove && !value.file && <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">La imagen se quitará al guardar.</p>}
          {error && <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
        </div>
      </div>
    </section>
  );
}
