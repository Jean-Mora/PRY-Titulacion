/**
 * Búsqueda de texto sin distinguir tildes ni mayúsculas y por partes de
 * palabra: "lap" encuentra "Lápiz", "nino" encuentra "Niño".
 *
 * No se usa $text (índice de texto) porque solo encuentra palabras completas,
 * y el buscador del catálogo consulta mientras el cliente escribe.
 */
const MAX_WORDS = 8;

/** Letra base → todas sus formas (y la tilde como carácter aparte, NFD). */
const VARIANTS = {
  a: '[aáàäâãAÁÀÄÂÃ]',
  e: '[eéèëêEÉÈËÊ]',
  i: '[iíìïîIÍÌÏÎ]',
  o: '[oóòöôõOÓÒÖÔÕ]',
  u: '[uúùüûUÚÙÜÛ]',
  n: '[nñNÑ]',
  c: '[cçCÇ]',
};
// Caracteres reales, no la secuencia \\u0300: el motor de MongoDB (PCRE2) no la admite.
const MARK = '[\u0300-\u036f]?';

function wordToRegex(word) {
  const source = [...word]
    .map((ch) => (VARIANTS[ch] ? VARIANTS[ch] + MARK : ch.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')))
    .join('');
  return new RegExp(source, 'i');
}

/** "Cuaderno AZÚL" → una expresión por palabra; el producto debe cumplir todas. */
function searchWords(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, MAX_WORDS)
    .map(wordToRegex);
}

module.exports = { searchWords };
