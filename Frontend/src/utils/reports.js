/**
 * Utilidades de los reportes (incremento 6): período, formatos y CSV.
 * Las fechas se manejan como texto AAAA-MM-DD en hora de Ecuador, igual que
 * el backend, para que "hoy" sea el mismo día en el local y en el servidor.
 */

const TIME_ZONE = 'America/Guayaquil';
const isoDay = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

/** Hoy en Ecuador como AAAA-MM-DD. */
export function todayEC(now = new Date()) {
  return isoDay.format(now);
}

/** Suma (o resta) días a una fecha AAAA-MM-DD. */
export function addDays(day, n) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Días entre dos fechas AAAA-MM-DD, contando ambas. */
export function daysBetween(from, to) {
  return Math.round((new Date(`${to}T12:00:00Z`) - new Date(`${from}T12:00:00Z`)) / 86_400_000) + 1;
}

export const PERIODS = [
  { id: '7', label: '7 días' },
  { id: '30', label: '30 días' },
  { id: '90', label: '90 días' },
  { id: 'rango', label: 'Personalizado' },
];

/**
 * Período del reporte a partir de la URL (?periodo=7|30|90|rango&desde&hasta).
 * Un rango incompleto o al revés se completa con los últimos 30 días.
 */
export function resolvePeriod({ periodo, desde, hasta }, today = todayEC()) {
  if (periodo === 'rango' && desde && hasta && desde <= hasta) {
    return { id: 'rango', from: desde, to: hasta, days: daysBetween(desde, hasta) };
  }
  const n = ['7', '30', '90'].includes(periodo) ? Number(periodo) : 30;
  return { id: periodo === 'rango' ? 'rango' : String(n), from: addDays(today, -(n - 1)), to: today, days: n };
}

const dayMedium = new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const dateEC = new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TIME_ZONE });

/** Fecha de un instante (ISO) en hora de Ecuador: "20 dic. 2026". */
export function formatDate(iso) {
  return iso ? dateEC.format(new Date(iso)) : '';
}
/** "1 dic. 2026 – 23 dic. 2026" */
export function formatRange(from, to) {
  return `${dayMedium.format(new Date(`${from}T12:00:00Z`))} – ${dayMedium.format(new Date(`${to}T12:00:00Z`))}`;
}

const integer = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 });

export function formatInt(n) {
  return integer.format(Number(n) || 0);
}
/** El backend manda porcentajes ya calculados (33.3); null = sin datos. */
export function formatPercent(value) {
  return value === null || value === undefined ? '—' : `${decimal.format(value)} %`;
}
export function formatDecimal(n) {
  return decimal.format(Number(n) || 0);
}

/** Tiempo promedio de una cotización hasta la venta: "< 1 h", "5 h", "1,5 días". */
export function formatHours(hours) {
  if (hours === null || hours === undefined) return '—';
  if (hours < 1) return '< 1 h';
  if (hours < 48) return `${decimal.format(hours)} h`;
  return `${decimal.format(hours / 24)} días`;
}

/**
 * Días de cobertura: cuánto dura el stock al ritmo de venta del período.
 * tone: 'danger' (sin stock o menos de 7 días), 'warning' (menos de 15), 'neutral'.
 * El backend la manda en días enteros (0 también si queda menos de un día);
 * por eso se mira el stock para decir "Sin stock".
 */
export function coverageInfo(days, stock) {
  if (stock !== undefined && stock <= 0) return { text: 'Sin stock', tone: 'danger' };
  if (days === null || days === undefined) return { text: '—', tone: 'neutral' };
  const text = days < 1 ? 'Menos de 1 día' : `${formatInt(days)} ${days === 1 ? 'día' : 'días'}`;
  if (days < 7) return { text, tone: 'danger' };
  if (days < 15) return { text, tone: 'warning' };
  return { text, tone: 'neutral' };
}

/** "Esferográfico BIC · Azul" (sin la etiqueta "Única"). */
export function variantName(item) {
  return item.label && item.label !== 'Única' ? `${item.name} · ${item.label}` : item.name;
}

/**
 * CSV para Excel en español: separador ";" y decimales con coma.
 * columns = [{ header, value: (row) => string | number }]
 */
export function toCsv(rows, columns) {
  const cell = (v) => {
    if (v === null || v === undefined) return '';
    const text = typeof v === 'number' ? String(v).replace('.', ',') : String(v);
    return /[;"\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [columns.map((c) => cell(c.header)).join(';')];
  for (const row of rows) lines.push(columns.map((c) => cell(c.value(row))).join(';'));
  return lines.join('\r\n');
}
