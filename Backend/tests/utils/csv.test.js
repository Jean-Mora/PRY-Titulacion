/**
 * Lector de CSV (utils/csv.js): formatos que produce Excel.
 */
const { parseCsv } = require('../../src/utils/csv');

const buf = (text) => Buffer.from(text, 'utf8');

describe('parseCsv', () => {
  test('detecta ";" (Excel en español) y "," ', () => {
    expect(parseCsv(buf('sku;nombre\nA;B')).delimiter).toBe(';');
    expect(parseCsv(buf('sku,nombre\nA,B')).delimiter).toBe(',');
  });

  test('respeta comillas: separador, saltos de línea y comillas dobles dentro del campo', () => {
    const { rows } = parseCsv(buf('sku;descripcion\nA;"Tinta; azul"\nB;"Línea 1\nLínea 2"\nC;"Dice ""hola"""\n'));
    expect(rows.map((r) => r.values[1])).toEqual(['Tinta; azul', 'Línea 1\nLínea 2', 'Dice "hola"']);
  });

  test('numera las filas como las ve el usuario (cabecera = 1), aun con saltos de línea dentro de comillas', () => {
    const { rows } = parseCsv(buf('sku;d\nA;"x\ny"\nB;z\r\nC;w'));
    expect(rows.map((r) => [r.values[0], r.line])).toEqual([['A', 2], ['B', 4], ['C', 5]]);
  });

  test('quita el BOM de UTF-8 y lee Windows-1252 (Excel en Windows)', () => {
    const bom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), buf('sku;nombre\nA;Lápiz')]);
    expect(parseCsv(bom).header).toEqual(['sku', 'nombre']);
    const latin1 = Buffer.from('sku;nombre\nA;L\xe1piz', 'latin1');
    expect(parseCsv(latin1).rows[0].values[1]).toBe('Lápiz');
  });

  test('ignora filas vacías, incluidas las ";;;" que deja Excel al final', () => {
    const { rows } = parseCsv(buf('sku;nombre\n\nA;B\n;;\n;\n'));
    expect(rows).toHaveLength(1);
  });

  test('respeta la línea "sep=" de Excel y la salta; la cabecera sigue siendo la línea 1', () => {
    const { delimiter, header, rows } = parseCsv(buf('sep=;\r\nsku;nombre;precio\r\nA;Lápiz;0.35\r\nB;Goma, blanca;0.20'));
    expect(delimiter).toBe(';');
    expect(header).toEqual(['sku', 'nombre', 'precio']);
    expect(rows.map((r) => [r.line, ...r.values])).toEqual([
      [2, 'A', 'Lápiz', '0.35'],
      [3, 'B', 'Goma, blanca', '0.20'], // la coma no corta el campo: manda "sep="
    ]);
    expect(parseCsv(buf('SEP=,\nsku,nombre\nA,B')).delimiter).toBe(',');
  });

  test('una celda que empieza con "sep=" en la cabecera no se confunde con la indicación', () => {
    expect(parseCsv(buf('sep=algo;nombre\nA;B')).header).toEqual(['sep=algo', 'nombre']);
  });

  test('archivo vacío → sin cabecera', () => {
    expect(parseCsv(buf(''))).toMatchObject({ header: [], rows: [] });
  });
});
