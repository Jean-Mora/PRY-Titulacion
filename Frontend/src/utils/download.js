/**
 * Descarga un texto como archivo desde el navegador (sin pasar por el servidor).
 * Se usa para la plantilla CSV de importación.
 */
export function downloadText(filename, text, type = 'text/csv;charset=utf-8') {
  // BOM para que Excel abra el CSV en UTF-8 y respete tildes y "ñ".
  const blob = new Blob(['﻿', text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
