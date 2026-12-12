import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import QuickSalePage from './QuickSalePage.jsx';
import { setToken } from '../../../api/http.js';
import { serverEmit } from '../../../test/fakeSocket.js';
import { jsonResponse, mockFetch, renderWithProviders } from '../../../test/utils.jsx';

afterEach(() => vi.unstubAllGlobals());

const BIC = {
  _id: 'p1', sku: 'ESF-BIC', name: 'Esferográfico BIC', price: 0.3, stock: 7, imageUrl: '',
  variants: [
    { _id: 'v1', sku: 'ESF-BIC-AZ', label: 'Azul', stock: 5 },
    { _id: 'v2', sku: 'ESF-BIC-RO', label: 'Rojo', stock: 2 },
  ],
};

function renderPage(routes = {}) {
  setToken('t');
  const fetch = mockFetch({
    'GET /api/auth/me': () => jsonResponse({ user: { name: 'Luis', role: 'vendedor' } }),
    'GET /api/products': () => jsonResponse({ items: [BIC], page: 1, pages: 1, total: 1 }),
    ...routes,
  });
  renderWithProviders(
    <Routes>
      <Route path="/admin/venta" element={<QuickSalePage />} />
    </Routes>,
    { route: '/admin/venta' },
  );
  return fetch;
}

async function pick(user, text = 'bic') {
  await user.type(await screen.findByRole('combobox', { name: 'Buscar producto' }), text);
  await user.click(await screen.findByRole('option', { name: /Esferográfico BIC/ }));
}

describe('QuickSalePage', () => {
  it('busca solo productos activos y registra una salida con la variante y cantidad elegidas', async () => {
    const fetch = renderPage({
      'POST /api/movements': (_u, init) =>
        jsonResponse(
          {
            movement: { _id: 'm1', type: 'salida', quantity: 3, createdAt: '2026-12-11T15:00:00Z' },
            product: { _id: 'p1', name: 'Esferográfico BIC', stock: 4 },
            variant: { _id: 'v1', label: 'Azul', stock: 2 },
          },
          201,
        ),
    });
    const user = userEvent.setup();
    await pick(user);

    const search = fetch.mock.calls.find(([u]) => String(u).includes('/api/products?'))[0];
    expect(String(search)).toContain('active=true');

    await user.click(screen.getByRole('radio', { name: /Azul/ }));
    await user.click(screen.getByRole('button', { name: 'Sumar 1' }));
    await user.click(screen.getByRole('button', { name: 'Sumar 1' }));
    expect(screen.getByText('$0,90')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Registrar venta' }));

    expect(await screen.findByText(/Venta registrada: 3 × Esferográfico BIC \(Azul\). Quedan 2/)).toBeInTheDocument();
    const post = fetch.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(post[1].body)).toEqual({ type: 'salida', productId: 'p1', variantId: 'v1', quantity: 3 });
    expect(screen.getByText('Total del turno')).toBeInTheDocument();
  });

  it('con el SKU exacto de una variante (lector de código) la deja elegida', async () => {
    renderPage();
    const user = userEvent.setup();
    await pick(user, 'esf-bic-ro');
    expect(screen.getByRole('radio', { name: /Rojo/ })).toBeChecked();
  });

  it('no deja vender más de lo que hay y muestra el error del servidor', async () => {
    renderPage({
      'POST /api/movements': () => jsonResponse({ error: { code: 'INSUFFICIENT_STOCK', message: 'Solo hay 1 unidad de ESF-BIC-RO.' } }, 409),
    });
    const user = userEvent.setup();
    await pick(user);
    await user.click(screen.getByRole('radio', { name: /Rojo/ }));
    expect(screen.getByRole('button', { name: 'Sumar 1' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Sumar 1' }));
    expect(screen.getByRole('button', { name: 'Sumar 1' })).toBeDisabled(); // 2 de 2

    await user.click(screen.getByRole('button', { name: 'Registrar venta' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Solo hay 1 unidad');
  });

  it('actualiza el stock en vivo cuando otro usuario vende (stock:updated)', async () => {
    renderPage();
    const user = userEvent.setup();
    await pick(user);
    expect(screen.getByRole('radio', { name: /Rojo/ }).closest('label')).toHaveTextContent('2 u.');

    act(() => serverEmit('stock:updated', { productId: 'p1', variantId: 'v2', stock: 0, productStock: 5 }));
    const rojo = screen.getByRole('radio', { name: /Rojo/ });
    expect(rojo).toBeDisabled();
    expect(rojo.closest('label')).toHaveTextContent('Agotado');
  });

  describe('con stock negativo permitido (ALLOW_NEGATIVE_STOCK)', () => {
    const allow = { 'GET /api/movements/settings': () => jsonResponse({ allowNegativeStock: true }) };

    it('no bloquea: deja vender más que el stock, avisa en cuánto quedará y manda la venta', async () => {
      const fetch = renderPage({
        ...allow,
        'POST /api/movements': () =>
          jsonResponse(
            {
              movement: { _id: 'm1', type: 'salida', quantity: 4, createdAt: '2026-12-11T15:00:00Z' },
              product: { _id: 'p1', name: 'Esferográfico BIC', stock: 3 },
              variant: { _id: 'v2', label: 'Rojo', stock: -2 },
            },
            201,
          ),
      });
      const user = userEvent.setup();
      await pick(user);
      await user.click(screen.getByRole('radio', { name: /Rojo/ }));
      for (let i = 0; i < 3; i += 1) await user.click(screen.getByRole('button', { name: 'Sumar 1' }));
      expect(screen.getByRole('button', { name: 'Sumar 1' })).toBeEnabled();
      expect(screen.getByText(/faltan 2 u\./)).toHaveTextContent('quedará en −2');

      await user.click(screen.getByRole('button', { name: 'Registrar venta' }));
      expect(await screen.findByText(/Quedan −2/)).toBeInTheDocument();
      const post = fetch.mock.calls.find(([, init]) => init?.method === 'POST');
      expect(JSON.parse(post[1].body)).toMatchObject({ variantId: 'v2', quantity: 4 });
    });

    it('las variantes agotadas o en negativo se pueden elegir', async () => {
      const SOLD_OUT = { ...BIC, variants: [{ _id: 'v1', sku: 'ESF-BIC-AZ', label: 'Azul', stock: 0 }, { _id: 'v2', sku: 'ESF-BIC-RO', label: 'Rojo', stock: -3 }] };
      renderPage({ ...allow, 'GET /api/products': () => jsonResponse({ items: [SOLD_OUT], page: 1, pages: 1, total: 1 }) });
      const user = userEvent.setup();
      await pick(user);
      expect(screen.getByRole('radio', { name: /Azul/ })).toBeEnabled();
      expect(screen.getByRole('radio', { name: /Rojo/ }).closest('label')).toHaveTextContent('−3 u.');
      await user.click(screen.getByRole('radio', { name: /Rojo/ }));
      expect(screen.getByRole('button', { name: 'Registrar venta' })).toBeEnabled();
    });
  });

  it('sin stock negativo permitido, las variantes agotadas siguen bloqueadas', async () => {
    const SOLD_OUT = { ...BIC, variants: [{ _id: 'v1', sku: 'ESF-BIC-AZ', label: 'Azul', stock: 0 }, { _id: 'v2', sku: 'ESF-BIC-RO', label: 'Rojo', stock: 2 }] };
    renderPage({
      'GET /api/movements/settings': () => jsonResponse({ allowNegativeStock: false }),
      'GET /api/products': () => jsonResponse({ items: [SOLD_OUT], page: 1, pages: 1, total: 1 }),
    });
    const user = userEvent.setup();
    await pick(user);
    expect(screen.getByRole('radio', { name: /Azul/ })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /Rojo/ })).toBeChecked(); // la única con stock
  });

  describe('más vendidos en este equipo', () => {
    it('sin ventas muestra cómo funciona; después de vender, el producto aparece y se abre de un toque', async () => {
      renderPage({
        'POST /api/movements': () =>
          jsonResponse(
            {
              movement: { _id: 'm1', type: 'salida', quantity: 2, createdAt: '2026-12-11T15:00:00Z' },
              product: { _id: 'p1', name: 'Esferográfico BIC', stock: 5 },
              variant: { _id: 'v1', label: 'Azul', stock: 3 },
            },
            201,
          ),
        'GET /api/products/p1': () => jsonResponse({ product: BIC }),
      });
      const user = userEvent.setup();
      expect(await screen.findByText(/Aquí aparecerán los productos que más vendas/)).toBeInTheDocument();

      await pick(user);
      await user.click(screen.getByRole('radio', { name: /Azul/ }));
      await user.click(screen.getByRole('button', { name: 'Sumar 1' }));
      await user.click(screen.getByRole('button', { name: 'Registrar venta' }));

      const top = await screen.findByRole('button', { name: /Esferográfico BIC.*2 vendidos/ });
      expect(JSON.parse(localStorage.getItem('jf_mas_vendidos')).p1).toMatchObject({ name: 'Esferográfico BIC', units: 2 });

      await user.click(top);
      expect(await screen.findByRole('radio', { name: /Azul/ })).toBeInTheDocument();
    });

    it('lee la lista guardada y ordena por unidades vendidas', async () => {
      localStorage.setItem(
        'jf_mas_vendidos',
        JSON.stringify({
          a: { id: 'a', name: 'Lápiz HB', sku: 'LAP', price: 0.25, units: 3, lastAt: 1 },
          b: { id: 'b', name: 'Cuaderno', sku: 'CUA', price: 1.5, units: 9, lastAt: 1 },
        }),
      );
      renderPage();
      const section = (await screen.findByRole('heading', { name: 'Más vendidos en este equipo' })).closest('section');
      const names = within(section).getAllByRole('button').map((b) => b.textContent);
      expect(names[0]).toContain('Cuaderno');
      expect(names[1]).toContain('Lápiz HB');
    });
  });
});
