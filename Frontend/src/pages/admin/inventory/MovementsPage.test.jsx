import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import MovementsPage from './MovementsPage.jsx';
import { setToken } from '../../../api/http.js';
import { jsonResponse, mockFetch, renderWithProviders } from '../../../test/utils.jsx';

afterEach(() => vi.unstubAllGlobals());

const mov = (over) => ({
  _id: Math.random().toString(36).slice(2),
  reference: '',
  createdAt: '2026-12-10T15:00:00Z',
  product: { _id: 'p1', name: 'Cuaderno 100 hojas', sku: 'CUA-100' },
  variant: { _id: 'v1', sku: 'CUA-100', label: 'Única' },
  user: { _id: 'u1', name: 'Ana' },
  ...over,
});

const LIST = {
  items: [
    mov({ type: 'salida', reason: 'venta', quantity: 3, stockAfter: 7, price: 1.5 }),
    mov({ type: 'ajuste', reason: 'conteo', quantity: -1, stockAfter: 10, price: null }),
    mov({ type: 'entrada', reason: 'compra', quantity: 11, stockAfter: 11, reference: 'FAC-12', price: null }),
    mov({ type: 'salida', reason: 'venta', quantity: 2, stockAfter: 0, price: null }),
  ],
  page: 1, limit: 25, total: 4, pages: 1,
};

const CUADERNO = { _id: 'p1', sku: 'CUA-100', name: 'Cuaderno 100 hojas', price: 1.5, stock: 7, variants: [{ _id: 'v1', sku: 'CUA-100', label: 'Única', stock: 7 }] };

function renderPage(route = '/admin/inventario', routes = {}) {
  setToken('t');
  const fetch = mockFetch({
    'GET /api/auth/me': () => jsonResponse({ user: { name: 'Ana', role: 'admin' } }),
    'GET /api/movements': () => jsonResponse(LIST),
    'GET /api/products': () => jsonResponse({ items: [CUADERNO], page: 1, pages: 1, total: 1 }),
    ...routes,
  });
  renderWithProviders(
    <Routes>
      <Route path="/admin/inventario" element={<MovementsPage />} />
    </Routes>,
    { route },
  );
  return fetch;
}

const postBody = (fetch) => JSON.parse(fetch.mock.calls.find(([, init]) => init?.method === 'POST')[1].body);

describe('MovementsPage', () => {
  it('lista los movimientos con la cantidad con signo y el stock final', async () => {
    renderPage();
    const rows = (await screen.findAllByRole('row')).slice(1);
    expect(within(rows[0]).getByText('−3')).toBeInTheDocument();
    expect(within(rows[0]).getByText('Venta')).toBeInTheDocument();
    expect(within(rows[1]).getByText('−1')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Conteo físico')).toBeInTheDocument();
    expect(within(rows[2]).getByText('+11')).toBeInTheDocument();
    expect(within(rows[2]).getByText('FAC-12')).toBeInTheDocument();
    expect(within(rows[0]).getByRole('link', { name: 'Cuaderno 100 hojas' })).toHaveAttribute('href', '/admin/kardex/p1');
  });

  it('muestra el importe de cada venta con el precio guardado; las ventas antiguas dicen "Sin precio"', async () => {
    renderPage();
    const rows = (await screen.findAllByRole('row')).slice(1);
    expect(within(rows[0]).getByText('$4,50')).toBeInTheDocument();
    expect(within(rows[0]).getByText('$1,50 c/u')).toBeInTheDocument();
    expect(within(rows[1]).queryByText(/\$/)).not.toBeInTheDocument(); // un ajuste no tiene precio
    expect(within(rows[2]).queryByText(/\$|Sin precio/)).not.toBeInTheDocument();
    expect(within(rows[3]).getByText('Sin precio')).toBeInTheDocument();
  });

  it('los filtros de la URL llegan a la API', async () => {
    const fetch = renderPage('/admin/inventario?tipo=entrada&desde=2026-12-01&hasta=2026-12-10');
    await screen.findAllByRole('row');
    const url = String(fetch.mock.calls.find(([u]) => String(u).includes('/api/movements'))[0]);
    expect(url).toContain('type=entrada');
    expect(url).toContain('from=2026-12-01');
    expect(url).toContain('to=2026-12-10');
  });

  it('registra una entrada con cantidad y n.º de factura', async () => {
    const fetch = renderPage('/admin/inventario', {
      'POST /api/movements': () =>
        jsonResponse({ movement: { _id: 'm9', type: 'entrada', quantity: 24 }, product: CUADERNO, variant: { _id: 'v1', label: 'Única', stock: 31 } }, 201),
    });
    const user = userEvent.setup();
    await screen.findAllByRole('row');
    await user.click(screen.getByRole('button', { name: 'Registrar entrada' }));
    const dialog = screen.getByRole('dialog', { name: 'Registrar entrada' });
    await user.type(within(dialog).getByRole('combobox', { name: 'Buscar producto' }), 'cua');
    await user.click(await within(dialog).findByRole('option', { name: /Cuaderno/ }));
    await user.type(within(dialog).getByLabelText('Cantidad que llega'), '24');
    expect(within(dialog).getByRole('status')).toHaveTextContent('Stock: 7 → 31');
    await user.type(within(dialog).getByLabelText('Referencia (n.º de factura)'), 'FAC-001-99');
    await user.click(within(dialog).getByRole('button', { name: 'Registrar entrada' }));

    expect(await screen.findByText(/Entrada registrada: Cuaderno 100 hojas, \+24. Stock actual: 31/)).toBeInTheDocument();
    expect(postBody(fetch)).toEqual({ type: 'entrada', productId: 'p1', variantId: 'v1', quantity: 24, reference: 'FAC-001-99' });
  });

  it('ajuste por conteo: muestra la diferencia, manda countedStock y no deja guardar un conteo igual al stock', async () => {
    const fetch = renderPage('/admin/inventario', {
      'POST /api/movements': () =>
        jsonResponse({ movement: { _id: 'm9', type: 'ajuste', quantity: -2 }, product: CUADERNO, variant: { _id: 'v1', label: 'Única', stock: 5 } }, 201),
    });
    const user = userEvent.setup();
    await screen.findAllByRole('row');
    await user.click(screen.getByRole('button', { name: 'Ajuste por conteo' }));
    const dialog = screen.getByRole('dialog', { name: 'Ajuste por conteo físico' });
    await user.type(within(dialog).getByRole('combobox', { name: 'Buscar producto' }), 'cua');
    await user.click(await within(dialog).findByRole('option', { name: /Cuaderno/ }));

    const counted = within(dialog).getByLabelText('Stock contado');
    await user.type(counted, '7');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar ajuste' }));
    expect(within(dialog).getByText('Es igual al stock actual: no hay nada que ajustar.')).toBeInTheDocument();
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);

    await user.clear(counted);
    await user.type(counted, '5');
    expect(within(dialog).getByRole('status')).toHaveTextContent('Diferencia: −2 · Stock: 7 → 5');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar ajuste' }));

    expect(await screen.findByText(/Ajuste registrado: Cuaderno 100 hojas, −2. Stock actual: 5/)).toBeInTheDocument();
    expect(postBody(fetch)).toEqual({ type: 'ajuste', productId: 'p1', variantId: 'v1', countedStock: 5 });
  });
});
