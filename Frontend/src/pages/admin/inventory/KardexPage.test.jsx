import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import KardexPage from './KardexPage.jsx';
import { setToken } from '../../../api/http.js';
import { serverEmit } from '../../../test/fakeSocket.js';
import { jsonResponse, mockFetch, renderWithProviders } from '../../../test/utils.jsx';

afterEach(() => vi.unstubAllGlobals());

const PRODUCT = {
  _id: 'p1', sku: 'ESF-BIC', name: 'Esferográfico BIC', stockMin: 5, stock: 4,
  variants: [
    { _id: 'v1', sku: 'ESF-BIC-AZ', label: 'Azul', stock: 4 },
    { _id: 'v2', sku: 'ESF-BIC-RO', label: 'Rojo', stock: 0 },
  ],
};
const ITEMS = [
  { _id: 'm1', type: 'entrada', reason: 'compra', quantity: 10, stockAfter: 10, price: null, reference: 'FAC-1', createdAt: '2026-12-01T10:00:00Z', variant: { _id: 'v1', label: 'Azul' }, user: { name: 'Ana' } },
  { _id: 'm2', type: 'salida', reason: 'venta', quantity: 6, stockAfter: 4, price: 0.3, reference: '', createdAt: '2026-12-02T10:00:00Z', variant: { _id: 'v1', label: 'Azul' }, user: { name: 'Luis' } },
];

function renderPage({ role = 'admin', kardex } = {}) {
  setToken('t');
  const fetch = mockFetch({
    'GET /api/auth/me': () => jsonResponse({ user: { name: 'Ana', role } }),
    'GET /api/products/p1/kardex': kardex ?? (() => jsonResponse({ product: PRODUCT, items: ITEMS, page: 1, limit: 50, total: 2, pages: 1 })),
  });
  renderWithProviders(
    <Routes>
      <Route path="/admin/kardex/:id" element={<KardexPage />} />
    </Routes>,
    { route: '/admin/kardex/p1' },
  );
  return fetch;
}

const kardexCalls = (fetch) => fetch.mock.calls.filter(([u]) => String(u).includes('/kardex')).map(([u]) => new URL(u, 'http://x'));

describe('KardexPage', () => {
  it('muestra el stock por variante y los movimientos en columnas Entra / Sale / Saldo', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Kárdex · Esferográfico BIC' })).toBeInTheDocument();
    expect(screen.getByText('En o bajo el mínimo')).toBeInTheDocument();

    const [, first, second] = screen.getAllByRole('row');
    const cells = (row) => within(row).getAllByRole('cell').map((c) => c.textContent);
    // Fecha, Variante, Movimiento, Entra, Sale, Saldo, Venta, Usuario, Referencia
    expect(cells(first).slice(3)).toEqual(['10', '', '10', '', 'Ana', 'FAC-1']);
    // La venta muestra el importe con el precio guardado (6 × $0,30).
    expect(cells(second).slice(3)).toEqual(['', '6', '4', '$1,80$0,30 c/u', 'Luis', '—']);
  });

  it('solo el admin ve los botones de entrada y ajuste', async () => {
    renderPage({ role: 'vendedor' });
    await screen.findByRole('heading', { name: /Kárdex/ });
    expect(screen.queryByRole('button', { name: 'Registrar entrada' })).not.toBeInTheDocument();
  });

  it('abre en la última página (los movimientos más recientes)', async () => {
    const fetch = renderPage({
      kardex: (url) => {
        const page = Number(new URL(url, 'http://x').searchParams.get('page'));
        return jsonResponse({ product: PRODUCT, items: page === 3 ? [ITEMS[1]] : ITEMS, page, limit: 50, total: 101, pages: 3 });
      },
    });
    await screen.findByText('Página', { exact: false });
    await vi.waitFor(() => expect(kardexCalls(fetch).at(-1).searchParams.get('page')).toBe('3'));
  });

  it('se recarga cuando llega un movimiento de este producto, y no de otros', async () => {
    const fetch = renderPage();
    await screen.findByRole('heading', { name: /Kárdex/ });
    const before = kardexCalls(fetch).length;

    act(() => serverEmit('stock:updated', { productId: 'otro', variantId: 'x', stock: 1 }));
    act(() => serverEmit('stock:updated', { productId: 'p1', variantId: 'v1', stock: 3 }));
    await vi.waitFor(() => expect(kardexCalls(fetch).length).toBe(before + 1));
  });
});
