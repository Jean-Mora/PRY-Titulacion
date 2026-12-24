import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import ProductDetailPage from './ProductDetailPage.jsx';
import { applyCatalogStock } from './components/availability.js';
import { productInquiryText, whatsappLink } from '../../utils/whatsapp.js';
import { serverEmit } from '../../test/fakeSocket.js';
import { jsonResponse, mockFetch, renderWithProviders } from '../../test/utils.jsx';

afterEach(() => vi.unstubAllGlobals());

const BIC = {
  _id: 'p1', slug: 'bic', sku: 'ESF-BIC', name: 'Esferográfico BIC', price: 0.3, imageUrl: '', description: 'Punta media.',
  category: { name: 'Escritura', slug: 'escritura' }, tags: ['oferta'], stock: 5, available: true, lastUnits: false, variantsCount: 2,
  variants: [
    { _id: 'v1', sku: 'ESF-BIC-AZ', label: 'Azul', stock: 0, available: false, lastUnits: false },
    { _id: 'v2', sku: 'ESF-BIC-RO', label: 'Rojo', stock: 5, available: true, lastUnits: true },
  ],
};

function renderDetail(handler = () => jsonResponse({ product: BIC })) {
  mockFetch({ 'GET /api/catalog/bic': handler, 'GET /api/catalog/nada': handler });
  renderWithProviders(
    <Routes>
      <Route path="/producto/:slug" element={<ProductDetailPage />} />
    </Routes>,
    { route: `/producto/${handler === undefined ? 'bic' : 'bic'}` },
  );
}

describe('ProductDetailPage', () => {
  it('muestra ruta, precio, etiquetas, descripción y elige la primera variante con stock', async () => {
    renderDetail();
    expect(await screen.findByRole('heading', { name: 'Esferográfico BIC' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Escritura' })).toHaveAttribute('href', '/categoria/escritura');
    expect(screen.getByText('$0,30')).toBeInTheDocument();
    expect(screen.getByText('Oferta')).toBeInTheDocument();
    expect(screen.getByText('Punta media.')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Rojo/ })).toBeChecked();
    expect(screen.getByRole('status')).toHaveTextContent('Últimas unidades · Rojo');
    expect(screen.getByText('SKU ESF-BIC-RO')).toBeInTheDocument();
  });

  it('al elegir una variante agotada lo dice y ofrece avisar', async () => {
    renderDetail();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('radio', { name: /Azul/ }));
    expect(screen.getAllByText(/Agotado/)[0]).toBeInTheDocument();
    expect(screen.getByText(/Ahora no hay stock de Azul/)).toBeInTheDocument();
  });

  it('sin número de WhatsApp configurado invita a consultar en el local', async () => {
    renderDetail();
    expect(await screen.findByText('Consúltalo en el local de la papelería.')).toBeInTheDocument();
  });

  it('stock en vivo: si se agota la variante elegida cambia sin recargar', async () => {
    renderDetail();
    await screen.findByRole('radio', { name: /Rojo/ });
    await act(async () => {});
    act(() => serverEmit('stock:updated', { productId: 'p1', variantId: 'v2', stock: 0, productStock: 0, lastUnits: false, productLastUnits: false }));
    expect(screen.getByRole('status')).toHaveTextContent('Agotado · Rojo');
  });

  it('producto inexistente o inactivo (404) muestra su aviso', async () => {
    renderDetail(() => jsonResponse({ error: { code: 'PRODUCT_NOT_FOUND', message: 'No existe.' } }, 404));
    expect(await screen.findByText('Este producto no está disponible')).toBeInTheDocument();
  });
});

describe('utils/whatsapp', () => {
  it('arma el enlace wa.me con el mensaje codificado y el producto ya escrito', () => {
    const text = productInquiryText(BIC, BIC.variants[1], 'https://jeanfabri.ec/producto/bic');
    expect(text).toContain('Esferográfico BIC (Rojo) — SKU ESF-BIC-RO — $0,30');
    expect(text).toContain('¿Está disponible?');
    const link = whatsappLink(text, '593991234567');
    expect(link.startsWith('https://wa.me/593991234567?text=')).toBe(true);
    expect(decodeURIComponent(link.split('text=')[1])).toBe(text);
    expect(whatsappLink('hola', '')).toBe('https://wa.me/?text=hola');
  });
});

describe('applyCatalogStock', () => {
  it('recorta negativos a 0 (un admin con sesión recibe valores reales) y actualiza variante y total', () => {
    const next = applyCatalogStock(BIC, { productId: 'p1', variantId: 'v2', stock: -2, productStock: -2, lastUnits: false, productLastUnits: false });
    expect(next.variants[1]).toMatchObject({ stock: 0, available: false });
    expect(next).toMatchObject({ stock: 0, available: false, lastUnits: false });
    expect(applyCatalogStock(BIC, { productId: 'otro', variantId: 'v2', stock: 1 })).toBe(BIC);
  });

  it('en la tarjeta (sin variantes) usa productLastUnits', () => {
    const card = { _id: 'p1', stock: 10, available: true, lastUnits: false };
    expect(applyCatalogStock(card, { productId: 'p1', variantId: 'v1', stock: 2, productStock: 2, productLastUnits: true })).toMatchObject({ stock: 2, lastUnits: true });
  });
});
