/**
 * Lector de CSV sin dependencias, pensado para archivos que salen de Excel.
 *
 *  - Separador: detecta "," o ";" mirando la primera línea (Excel en español,
 *    con coma decimal, guarda con ";").
 *  - Línea "sep=;" (o "sep=,") al inicio: es la indicación que Excel entiende
 *    para elegir el separador sin importar la configuración regional. La usa la
 *    plantilla del frontend; si viene, manda ese separador y la línea se salta
 *    (la cabecera sigue siendo la línea 1, igual que la muestra Excel).
 *  - Comillas dobles según RFC 4180: campos con separador, saltos de línea o
 *    comillas ("" = una comilla).
 *  - Codificación: UTF-8 (con o sin BOM). Si el archivo no es UTF-8 válido, se
 *    lee como Windows-1252, que es lo que usa Excel en Windows al "Guardar como CSV".
 *  - Saltos de línea \n, \r\n o \r.
 *
 * Devuelve { delimiter, header: [...], rows: [{ line, values: [...] }] }, donde
 * `line` es el número de línea del archivo (la cabecera es la 1) para poder
 * reportar errores que el usuario encuentre al abrir el archivo.
 */

function decode(buffer) {
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Separador más probable según la primera línea (fuera de comillas). */
function detectDelimiter(text) {
  let commas = 0;
  let semicolons = 0;
  let inQuotes = false;
  for (const ch of text) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && (ch === '\n' || ch === '\r')) break;
    else if (!inQuotes && ch === ',') commas += 1;
    else if (!inQuotes && ch === ';') semicolons += 1;
  }
  return semicolons > commas ? ';' : ',';
}

/** Divide el texto en filas de campos, respetando comillas. */
function tokenize(text, delimiter) {
  const records = [];
  let field = '';
  let record = [];
  let line = 1;
  let recordLine = 1;
  let inQuotes = false;

  const endField = () => {
    record.push(field);
    field = '';
  };
  const endRecord = () => {
    endField();
    records.push({ line: recordLine, values: record });
    record = [];
  };

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\n' || (ch === '\r' && text[i + 1] !== '\n')) line += 1;
        field += ch;
      }
    } else if (ch === '"' && field === '') {
      inQuotes = true;
    } else if (ch === delimiter) {
      endField();
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      endRecord();
      line += 1;
      recordLine = line;
    } else {
      field += ch;
    }
  }
  if (field !== '' || record.length > 0) endRecord();
  return records;
}

const SEP_LINE = /^sep=([;,\t|])[ \t]*(?:\r\n|\n|\r|$)/i;

function parseCsv(buffer) {
  let text = decode(buffer);
  let delimiter;
  const sep = text.match(SEP_LINE);
  if (sep) {
    delimiter = sep[1];
    text = text.slice(sep[0].length);
  } else {
    delimiter = detectDelimiter(text);
  }
  const records = tokenize(text, delimiter)
    // Filas totalmente vacías (p. ej. ";;;;" al final de un archivo de Excel) se ignoran.
    .filter((r) => r.values.some((v) => v.trim() !== ''));

  if (records.length === 0) return { delimiter, header: [], rows: [] };
  const [head, ...rows] = records;
  return { delimiter, header: head.values.map((h) => h.trim()), rows };
}

module.exports = { parseCsv, decode, detectDelimiter };
