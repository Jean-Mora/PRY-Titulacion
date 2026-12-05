/**
 * Descarga un texto como archivo desde el navegador (sin pasar por el servidor).
 * Se usa para la plantilla CSV de importación.
 *
 * bom: antepone la marca UTF-8 para que Excel respete tildes y "ñ". Ojo: con
 * BOM, Excel ignora la línea "sep=;" de un CSV, así que la plantilla se
 * descarga sin BOM (y con ejemplos sin tildes).
 */
export function downloadText(filename, text, { type = 'text/csv;charset=utf-8', bom = true } = {}) {
  const blob = new Blob(bom ? ['﻿', text] : [text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
