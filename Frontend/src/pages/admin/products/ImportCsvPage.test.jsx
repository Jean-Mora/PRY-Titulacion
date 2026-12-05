import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import ImportCsvPage, { TEMPLATE } from './ImportCsvPage.jsx';
import { setToken } from '../../../api/http.js';
import { jsonResponse, mockFetch, renderWithProviders } from '../../../test/utils.jsx';

afterEach(() => vi.unstubAllGlobals());

const PREVIEW = {
  dryRun: true,
  delimiter: ';',
  rows: 3,
  ignoredColumns: ['proveedor'],
  created: 0,
  valid: [{ line: 2, sku: 'CUA-100', name: 'Cuaderno 100 hojas', category: 'Útiles escolares', price: 1.5, variants: 1 }],
  errors: [{ line: 3, sku: 'MAL-1', column: 'categoria', message: 'La categoría "Juguetes" no existe.' }],
};

function renderPage(importHandler) {
  setToken('t');
  const fetch = mockFetch({
    'GET /api/auth/me': () => jsonResponse({ user: { name: 'Admin', role: 'admin' } }),
    'POST /api/products/import': importHandler,
  });
  renderWithProviders(
    <Routes>
      <Route path="/admin/productos/importar" element={<ImportCsvPage />} />
      <Route path="/admin/productos" element={<p>Listado de productos</p>} />
    </Routes>,
    { route: '/admin/productos/importar' },
  );
  return fetch;
}

const csvFile = (name = 'productos.csv') => new File(['sku;nombre;categoria;precio\nCUA-100;Cuaderno;Útiles;1,50'], name, { type: 'text/csv' });

describe('ImportCsvPage', () => {
  it('sube el archivo en modo vista previa y muestra válidos, errores y columnas ignoradas', async () => {
    const fetch = renderPage(() => jsonResponse(PREVIEW));
    const user = userEvent.setup();
    await user.upload(await screen.findByLabelText('Archivo CSV'), csvFile());

    expect(await screen.findByText('Cuaderno 100 hojas')).toBeInTheDocument();
    const [url, init] = fetch.mock.calls.find(([u]) => String(u).includes('/import'));
    expect(String(url)).toContain('dryRun=true');
    expect(init.body).toBeInstanceOf(FormData);
    expect(init.body.get('file').name).toBe('productos.csv');

    const errors = screen.getByRole('heading', { name: 'Filas con errores (1)' }).closest('section');
    expect(within(errors).getByText('La categoría "Juguetes" no existe.')).toBeInTheDocument();
    expect(within(errors).getByText('MAL-1')).toBeInTheDocument();
    expect(screen.getByText(/proveedor/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Importar 1 producto' })).toBeEnabled();
  });

  it('al confirmar importa sin dryRun y muestra el resultado', async () => {
    const fetch = renderPage((url) =>
      String(url).includes('dryRun=true') ? jsonResponse(PREVIEW) : jsonResponse({ ...PREVIEW, dryRun: false, created: 1 }, 201),
    );
    const user = userEvent.setup();
    await user.upload(await screen.findByLabelText('Archivo CSV'), csvFile());
    await user.click(await screen.findByRole('button', { name: 'Importar 1 producto' }));

    expect(await screen.findByText(/Se creó 1 producto/)).toBeInTheDocument();
    const calls = fetch.mock.calls.filter(([u]) => String(u).includes('/import')).map(([u]) => String(u));
    expect(calls).toHaveLength(2);
    expect(calls[1]).not.toContain('dryRun');
    expect(screen.getByRole('link', { name: /Ver productos/ })).toHaveAttribute('href', '/admin/productos');
  });

  it('sin productos válidos no deja importar', async () => {
    renderPage(() => jsonResponse({ ...PREVIEW, valid: [] }));
    const user = userEvent.setup();
    await user.upload(await screen.findByLabelText('Archivo CSV'), csvFile());
    expect(await screen.findByRole('button', { name: 'Nada que importar' })).toBeDisabled();
  });

  it('muestra el error del servidor (p. ej. columnas faltantes) y deja elegir otro archivo', async () => {
    renderPage(() => jsonResponse({ error: { code: 'CSV_MISSING_COLUMNS', message: 'Al archivo le faltan columnas obligatorias: precio.' } }, 400));
    const user = userEvent.setup();
    await user.upload(await screen.findByLabelText('Archivo CSV'), csvFile());
    expect(await screen.findByRole('alert')).toHaveTextContent('faltan columnas obligatorias: precio');
    expect(screen.getByRole('button', { name: 'Elegir archivo' })).toBeInTheDocument();
  });

  it('rechaza en el navegador un archivo que no es .csv, sin llamar a la API', async () => {
    const fetch = renderPage(() => jsonResponse(PREVIEW));
    const user = userEvent.setup({ applyAccept: false });
    await user.upload(await screen.findByLabelText('Archivo CSV'), new File(['x'], 'lista.xlsx', { type: 'application/vnd.ms-excel' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('debe ser .csv');
    expect(fetch.mock.calls.some(([u]) => String(u).includes('/import'))).toBe(false);
  });
});

describe('plantilla CSV', () => {
  const lines = TEMPLATE.split('\r\n');

  it('empieza con "sep=;" para que Excel separe bien con cualquier configuración regional', () => {
    expect(lines[0]).toBe('sep=;');
    expect(lines[1].split(';')).toEqual([
      'sku', 'nombre', 'categoria', 'precio', 'costo', 'stock_minimo', 'descripcion',
      'etiquetas', 'activo', 'variante_sku', 'color', 'tamano', 'modelo',
    ]);
  });

  it('no tiene comas: si Excel ignorara "sep=", igual no cortaría ningún campo', () => {
    expect(TEMPLATE).not.toContain(',');
  });

  it('solo usa caracteres ASCII (se descarga sin BOM, que anularía "sep=")', () => {
    expect([...TEMPLATE].every((ch) => ch.charCodeAt(0) < 128)).toBe(true);
  });

  it('todas las filas tienen 13 columnas y los precios usan punto decimal', () => {
    for (const line of lines.slice(1)) expect(line.split(';')).toHaveLength(13);
    const prices = lines.slice(2).map((l) => l.split(';')[3]).filter(Boolean);
    expect(prices.every((p) => /^\d+\.\d{2}$/.test(p))).toBe(true);
  });
});
