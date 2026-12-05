import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { importProducts } from '../../../api/products.js';
import { downloadText } from '../../../utils/download.js';
import { formatUSD } from '../../../utils/format.js';
import Alert from '../../../components/Alert.jsx';
import Button from '../../../components/Button.jsx';
import Icon from '../../../components/Icon.jsx';
import Spinner from '../../../components/Spinner.jsx';

const MAX_BYTES = 2 * 1024 * 1024;

/**
 * Plantilla CSV que se abre bien en Excel con cualquier configuración regional:
 *  - Primera línea "sep=;": Excel usa ";" como separador aunque el equipo use
 *    "," (si no, corta los campos en cada coma). Excel la oculta al abrir y el
 *    backend la salta al importar.
 *  - Precios con punto decimal: la coma se confundiría con el separador.
 *  - Ejemplos sin tildes ni "ñ": el archivo se descarga sin BOM (con BOM Excel
 *    ignora "sep="), y así se ve igual en cualquier codificación. Las categorías
 *    se reconocen igual ("Utiles escolares" = "Útiles escolares").
 */
export const TEMPLATE = [
  'sep=;',
  'sku;nombre;categoria;precio;costo;stock_minimo;descripcion;etiquetas;activo;variante_sku;color;tamano;modelo',
  'CUA-100;Cuaderno 100 hojas cuadros;Utiles escolares;1.50;0.90;10;Cuaderno universitario;nuevo;si;;;;',
  'ESF-BIC;Esferografico BIC;Utiles escolares;0.30;0.18;24;;oferta;si;ESF-BIC-AZ;Azul;;',
  'ESF-BIC;;;;;;;;;ESF-BIC-RO;Rojo;;',
  'TEM-12;Temperas x12;Arte;3.50;2.40;5;;;si;;;;',
].join('\r\n');

const COLUMNS = [
  { name: 'sku', required: true, help: 'Código del producto. Si se repite en varias filas, cada fila es una variante.' },
  { name: 'nombre', required: true, help: 'Nombre que verá el cliente.' },
  { name: 'categoria', required: true, help: 'Nombre de una categoría que ya exista.' },
  { name: 'precio', required: true, help: 'Precio de venta: 1,50 o 1.50.' },
  { name: 'costo', help: 'Costo de compra (no se muestra en el catálogo).' },
  { name: 'stock_minimo', help: 'Cantidad para avisar que hay que reponer.' },
  { name: 'descripcion', help: 'Texto libre.' },
  { name: 'etiquetas', help: '"nuevo", "oferta" o ambas.' },
  { name: 'activo', help: '"si" o "no" (vacío = si).' },
  { name: 'variante_sku, color, tamano, modelo', help: 'Solo para productos con variantes.' },
];

function validateFile(file) {
  if (!file) return 'Elige un archivo.';
  if (!file.name.toLowerCase().endsWith('.csv')) return 'El archivo debe ser .csv. En Excel: Archivo → Guardar como → CSV.';
  if (file.size > MAX_BYTES) return 'El archivo supera 2 MB. Divídelo en varios archivos.';
  return '';
}

/**
 * /admin/productos/importar (solo admin). Tres pasos:
 *  1. Elegir el archivo (o descargar la plantilla).
 *  2. Vista previa: el servidor valida sin guardar (dryRun) y muestra los
 *     productos válidos y los errores por línea.
 *  3. Importar: se crean los válidos; las filas con error no se importan.
 */
export default function ImportCsvPage() {
  const [file, setFile] = useState(null);
  const [step, setStep] = useState('choose'); // choose | preview | done
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setFile(null);
    setReport(null);
    setError('');
    setStep('choose');
  };

  const preview = async (chosen) => {
    const problem = validateFile(chosen);
    setError(problem);
    if (problem) return;
    setFile(chosen);
    setBusy(true);
    try {
      setReport(await importProducts(chosen, { dryRun: true }));
      setStep('preview');
    } catch (err) {
      setError(err.message);
      setFile(null);
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      setReport(await importProducts(file, { dryRun: false }));
      setStep('done');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl animate-fade-in">
      <Link to="/admin/productos" className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline dark:text-brand-400">
        <Icon name="arrowLeft" className="h-4 w-4" />
        Productos
      </Link>
      <h1 className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">Importar productos desde CSV</h1>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
        Carga muchos productos a la vez desde una hoja de Excel guardada como CSV. Primero verás una vista previa; nada se guarda hasta que confirmes.
      </p>

      <Steps current={step} />

      {error && <Alert className="mt-4">{error}</Alert>}

      {step === 'choose' && <ChooseStep busy={busy} onFile={preview} />}
      {step === 'preview' && report && (
        <PreviewStep report={report} fileName={file?.name} busy={busy} onConfirm={confirm} onCancel={reset} />
      )}
      {step === 'done' && report && <DoneStep report={report} onAgain={reset} />}
    </div>
  );
}

function Steps({ current }) {
  const steps = [
    { id: 'choose', label: 'Elegir archivo' },
    { id: 'preview', label: 'Revisar' },
    { id: 'done', label: 'Resultado' },
  ];
  const index = steps.findIndex((s) => s.id === current);
  return (
    <ol className="mt-6 flex items-center gap-2 text-sm" aria-label="Pasos de la importación">
      {steps.map((s, i) => (
        <li key={s.id} className="flex items-center gap-2" aria-current={i === index ? 'step' : undefined}>
          <span
            className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
              i < index
                ? 'bg-green-600 text-white'
                : i === index
                  ? 'bg-brand-700 text-white'
                  : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            {i < index ? <Icon name="check" className="h-4 w-4" strokeWidth={2.5} /> : i + 1}
          </span>
          <span className={i === index ? 'font-semibold text-slate-900 dark:text-slate-100' : 'text-slate-500 dark:text-slate-400'}>{s.label}</span>
          {i < steps.length - 1 && <span aria-hidden="true" className="mx-1 h-px w-6 bg-slate-300 sm:w-10 dark:bg-slate-700" />}
        </li>
      ))}
    </ol>
  );
}

function ChooseStep({ busy, onFile }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  const onDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) onFile(dropped);
  };

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`flex min-h-64 flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition-colors duration-150 ${
          dragging
            ? 'border-brand-500 bg-brand-50 dark:bg-brand-950'
            : 'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900'
        }`}
      >
        {busy ? (
          <Spinner label="Revisando el archivo…" />
        ) : (
          <>
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300">
              <Icon name="upload" className="h-7 w-7" />
            </span>
            <p className="mt-4 font-semibold text-slate-900 dark:text-slate-100">Arrastra aquí tu archivo CSV</p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">o elígelo desde tu equipo (máx. 2 MB, 1000 filas)</p>
            <label className="mt-5">
              <span className="sr-only">Archivo CSV</span>
              <input
                ref={inputRef}
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  e.target.value = '';
                  if (chosen) onFile(chosen);
                }}
              />
            </label>
            <Button icon="folder" onClick={() => inputRef.current?.click()}>Elegir archivo</Button>
          </>
        )}
      </div>

      <aside className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
        <h2 className="font-semibold text-slate-900 dark:text-slate-100">Formato del archivo</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Usa la plantilla: ya tiene las columnas y ejemplos. Se acepta separador <code>;</code> o <code>,</code>.
        </p>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Al terminar en Excel: <strong>Archivo → Guardar como → CSV UTF-8</strong>, para que se conserven las tildes y la “ñ”.
        </p>
        <Button variant="secondary" size="sm" icon="download" className="mt-3" onClick={() => downloadText('plantilla-productos.csv', TEMPLATE, { bom: false })}>
          Descargar plantilla
        </Button>
        <dl className="mt-4 space-y-2.5 text-sm">
          {COLUMNS.map((c) => (
            <div key={c.name}>
              <dt className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
                {c.name}
                {c.required && <span className="ml-1 font-sans text-red-600 dark:text-red-400">(obligatoria)</span>}
              </dt>
              <dd className="text-slate-600 dark:text-slate-400">{c.help}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          El stock no se importa: todos los productos empiezan en 0 y la mercadería se ingresa con movimientos de inventario. Los SKU que ya existen no se modifican.
        </p>
      </aside>
    </div>
  );
}

function Stat({ label, value, tone = 'neutral' }) {
  const tones = {
    neutral: 'text-slate-900 dark:text-slate-100',
    success: 'text-green-700 dark:text-green-400',
    danger: 'text-red-600 dark:text-red-400',
  };
  return (
    <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${tones[tone]}`}>{value}</p>
    </div>
  );
}

function ErrorsTable({ errors }) {
  if (errors.length === 0) return null;
  return (
    <section aria-labelledby="errores-title" className="mt-6">
      <h2 id="errores-title" className="font-semibold text-slate-900 dark:text-slate-100">
        Filas con errores ({errors.length})
      </h2>
      <p className="text-sm text-slate-600 dark:text-slate-400">Estas filas no se importan. Corrígelas en el archivo y vuelve a subirlo.</p>
      <div className="mt-3 max-h-96 overflow-auto rounded-xl bg-white shadow-sm ring-1 ring-red-200 dark:bg-slate-900 dark:ring-red-900">
        <table className="w-full min-w-[520px] text-left text-sm">
          <thead className="sticky top-0 bg-red-50 text-xs uppercase tracking-wide text-red-800 dark:bg-red-950 dark:text-red-200">
            <tr>
              <th scope="col" className="px-4 py-2.5">Línea</th>
              <th scope="col" className="px-4 py-2.5">SKU</th>
              <th scope="col" className="px-4 py-2.5">Columna</th>
              <th scope="col" className="px-4 py-2.5">Problema</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {errors.map((e, i) => (
              <tr key={`${e.line}-${e.column}-${i}`}>
                <td className="px-4 py-2.5 tabular-nums text-slate-700 dark:text-slate-300">{e.line}</td>
                <td className="px-4 py-2.5 font-mono text-xs text-slate-700 dark:text-slate-300">{e.sku || '—'}</td>
                <td className="px-4 py-2.5 font-mono text-xs text-slate-700 dark:text-slate-300">{e.column}</td>
                <td className="px-4 py-2.5 text-slate-800 dark:text-slate-200">{e.message}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function PreviewStep({ report, fileName, busy, onConfirm, onCancel }) {
  const count = report.valid.length;
  return (
    <div className="mt-6">
      <p className="text-sm text-slate-600 dark:text-slate-400">
        Archivo: <strong className="font-semibold text-slate-800 dark:text-slate-200">{fileName}</strong>
      </p>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Filas leídas" value={report.rows} />
        <Stat label="Productos listos" value={count} tone="success" />
        <Stat label="Errores" value={report.errors.length} tone={report.errors.length ? 'danger' : 'neutral'} />
      </div>

      {report.ignoredColumns?.length > 0 && (
        <Alert tone="info" className="mt-4">
          Se ignorarán las columnas que no se reconocen: {report.ignoredColumns.join(', ')}.
        </Alert>
      )}

      <ErrorsTable errors={report.errors} />

      {count > 0 && (
        <section aria-labelledby="validos-title" className="mt-6">
          <h2 id="validos-title" className="font-semibold text-slate-900 dark:text-slate-100">Productos que se crearán ({count})</h2>
          <div className="mt-3 max-h-96 overflow-auto rounded-xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                <tr>
                  <th scope="col" className="px-4 py-2.5">Línea</th>
                  <th scope="col" className="px-4 py-2.5">Producto</th>
                  <th scope="col" className="px-4 py-2.5">Categoría</th>
                  <th scope="col" className="px-4 py-2.5 text-right">Precio</th>
                  <th scope="col" className="px-4 py-2.5 text-right">Variantes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {report.valid.map((p) => (
                  <tr key={p.sku}>
                    <td className="px-4 py-2.5 tabular-nums text-slate-500 dark:text-slate-400">{p.line}</td>
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{p.name}</p>
                      <p className="font-mono text-xs text-slate-500 dark:text-slate-400">{p.sku}</p>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400">{p.category}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-slate-900 dark:text-slate-100">{formatUSD(p.price)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300">{p.variants}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
        <Button variant="secondary" onClick={onCancel} disabled={busy}>Elegir otro archivo</Button>
        <Button icon="upload" onClick={onConfirm} loading={busy} disabled={count === 0}>
          {count === 0 ? 'Nada que importar' : `Importar ${count} producto${count === 1 ? '' : 's'}`}
        </Button>
      </div>
      {count > 0 && report.errors.length > 0 && (
        <p className="mt-2 text-right text-xs text-slate-500 dark:text-slate-400">Las filas con errores se omitirán.</p>
      )}
    </div>
  );
}

function DoneStep({ report, onAgain }) {
  return (
    <div className="mt-6">
      {report.created > 0 ? (
        <Alert tone="success">
          Se {report.created === 1 ? 'creó 1 producto' : `crearon ${report.created} productos`} con stock 0. Ingresa la mercadería con movimientos de inventario.
        </Alert>
      ) : (
        <Alert>No se creó ningún producto.</Alert>
      )}
      <ErrorsTable errors={report.errors} />
      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" icon="upload" onClick={onAgain}>Importar otro archivo</Button>
        <Link
          to="/admin/productos"
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-brand-800"
        >
          Ver productos
          <Icon name="arrowRight" className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}
