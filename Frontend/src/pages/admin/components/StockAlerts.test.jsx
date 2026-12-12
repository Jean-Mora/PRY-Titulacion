import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import StockAlerts from './StockAlerts.jsx';
import { setToken } from '../../../api/http.js';
import { serverEmit } from '../../../test/fakeSocket.js';
import { applyStockUpdate } from '../../../hooks/useStockLive.js';
import { jsonResponse, mockFetch, renderWithProviders } from '../../../test/utils.jsx';

afterEach(() => vi.unstubAllGlobals());

const alert = (over) => ({ productId: 'p1', variantId: 'v1', sku: 'CUA-100', name: 'Cuaderno', label: 'Única', stock: 2, stockMin: 5, ...over });

function renderAlerts(items) {
  setToken('t');
  mockFetch({
    'GET /api/auth/me': () => jsonResponse({ user: { name: 'Ana', role: 'admin' } }),
    'GET /api/products/alerts': () => jsonResponse({ items }),
  });
  renderWithProviders(<StockAlerts />);
}

describe('StockAlerts', () => {
  it('sin alertas muestra que todo está en orden', async () => {
    renderAlerts([]);
    expect(await screen.findByText(/Todo en orden/)).toBeInTheDocument();
  });

  it('una variante en negativo se muestra como faltante', async () => {
    renderAlerts([alert({ stock: -2 })]);
    expect(await screen.findByText('Faltan 2 u.')).toBeInTheDocument();
  });

  it('lista las alertas iniciales con enlace al kárdex', async () => {
    renderAlerts([alert({ stock: 0 })]);
    expect(await screen.findByText('Agotado')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver kárdex de Cuaderno' })).toHaveAttribute('href', '/admin/kardex/p1');
  });

  it('stock:low agrega la variante como nueva; stock:updated sobre el mínimo la quita', async () => {
    renderAlerts([alert()]);
    await screen.findByText('Cuaderno');

    act(() => serverEmit('stock:low', alert({ productId: 'p2', variantId: 'v9', sku: 'ESF-RO', name: 'Esfero', label: 'Rojo', stock: 1, stockMin: 3 })));
    expect(screen.getByText('Esfero')).toBeInTheDocument();
    expect(screen.getByText('Nueva')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /\(2\)/ })).toBeInTheDocument();

    act(() => serverEmit('stock:updated', { productId: 'p1', variantId: 'v1', stock: 20, productStock: 20 }));
    expect(screen.queryByText('Cuaderno')).not.toBeInTheDocument();
    expect(screen.getByText('Esfero')).toBeInTheDocument();
  });
});

describe('applyStockUpdate', () => {
  const product = { _id: 'p1', stock: 7, variants: [{ _id: 'v1', stock: 5 }, { _id: 'v2', stock: 2 }] };

  it('cambia la variante y usa productStock del servidor', () => {
    const next = applyStockUpdate(product, { productId: 'p1', variantId: 'v2', stock: 0, productStock: 5 });
    expect(next.variants.map((v) => v.stock)).toEqual([5, 0]);
    expect(next.stock).toBe(5);
    expect(product.variants[1].stock).toBe(2); // no muta el original
  });

  it('sin productStock recalcula; si el evento es de otro producto lo deja igual', () => {
    expect(applyStockUpdate(product, { productId: 'p1', variantId: 'v1', stock: 1 }).stock).toBe(3);
    expect(applyStockUpdate(product, { productId: 'p9', variantId: 'v1', stock: 1 })).toBe(product);
  });
});
