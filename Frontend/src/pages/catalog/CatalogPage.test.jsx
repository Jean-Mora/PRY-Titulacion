import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import CatalogPage from './CatalogPage.jsx';
import SearchBar from './components/SearchBar.jsx';
import { serverEmit } from '../../test/fakeSocket.js';
import { jsonResponse, mockFetch, renderWithProviders } from '../../test/utils.jsx';

afterEach(() => vi.unstubAllGlobals());

const item = (over) => ({
  _id: 'p1', slug: 'cuaderno-100', sku: 'CUA-100', name: 'Cuaderno 100 hojas', price: 1.5, imageUrl: '',
  category: { name: 'Útiles', slug: 'utiles' }, tags: [], stock: 20, available: true, lastUnits: false, variantsCount: 1,
  ...over,
});
const PAGE = (items, over = {}) => ({ items, page: 1, limit: 24, total: items.length, pages: 1, category: null, ...over });

function Where() {
  const loc = useLocation();
  return <output data-testid="where">{loc.pathname + loc.search}</output>;
}

function renderCatalog(route = '/', catalog = () => jsonResponse(PAGE([item()]))) {
  const fetch = mockFetch({
    'GET /api/catalog': catalog,
    'GET /api/categories': () => jsonResponse({ items: [{ _id: 'c1', name: 'Útiles', slug: 'utiles' }, { _id: 'c2', name: 'Arte', slug: 'arte' }] }),
  });
  renderWithProviders(
    <>
      <SearchBar />
      <Routes>
        <Route path="/" element={<CatalogPage />} />
        <Route path="/categoria/:slug" element={<CatalogPage />} />
      </Routes>
      <Where />
    </>,
    { route },
  );
  return fetch;
}

const catalogCalls = (fetch) => fetch.mock.calls.filter(([u]) => String(u).includes('/api/catalog')).map(([u]) => new URL(u, 'http://x'));

describe('CatalogPage', () => {
  it('muestra la portada y las tarjetas con etiquetas Nuevo, Oferta, Últimas unidades y Agotado', async () => {
    renderCatalog('/', () =>
      jsonResponse(
        PAGE([
          item({ tags: ['nuevo'] }),
          item({ _id: 'p2', slug: 'bic', name: 'Esferográfico BIC', tags: ['oferta'], lastUnits: true, stock: 3, variantsCount: 3 }),
          item({ _id: 'p3', slug: 'tem', name: 'Témperas x12', stock: 0, available: false }),
        ]),
      ),
    );
    expect(await screen.findByText('Todo para la escuela y la oficina, en un solo lugar')).toBeInTheDocument();

    const card = (name) => screen.getByRole('link', { name }).closest('article');
    expect(within(card('Cuaderno 100 hojas')).getByText('Nuevo')).toBeInTheDocument();
    expect(within(card('Cuaderno 100 hojas')).getByText('Disponible')).toBeInTheDocument();
    expect(within(card('Esferográfico BIC')).getByText('Oferta')).toBeInTheDocument();
    expect(within(card('Esferográfico BIC')).getAllByText('Últimas unidades')).toHaveLength(2); // etiqueta + disponibilidad
    expect(within(card('Esferográfico BIC')).getByText('3 opciones')).toBeInTheDocument();
    expect(within(card('Témperas x12')).getByText('Agotado')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cuaderno 100 hojas' })).toHaveAttribute('href', '/producto/cuaderno-100');
  });

  it('la búsqueda espera 300 ms, queda en la URL, oculta la portada y hace UNA petición', async () => {
    const fetch = renderCatalog();
    const user = userEvent.setup();
    await screen.findByText('Cuaderno 100 hojas');
    const before = catalogCalls(fetch).length;

    await user.type(screen.getByRole('searchbox', { name: 'Buscar productos' }), 'cuad');
    await vi.waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/?q=cuad'));
    await screen.findByRole('heading', { name: 'Resultados para “cuad”' });
    expect(screen.queryByText('Todo para la escuela y la oficina, en un solo lugar')).not.toBeInTheDocument();

    const after = catalogCalls(fetch).slice(before);
    expect(after).toHaveLength(1);
    expect(after[0].searchParams.get('q')).toBe('cuad');
  });

  it('los filtros de la URL llegan a la API y se pueden quitar con los chips', async () => {
    const fetch = renderCatalog('/categoria/utiles?min=1&max=5&etiqueta=oferta&disponibles=1&orden=precio-asc', () =>
      jsonResponse(PAGE([item()], { category: { name: 'Útiles', slug: 'utiles', description: 'Para el aula' } })),
    );
    const user = userEvent.setup();
    expect(await screen.findByRole('heading', { name: 'Útiles' })).toBeInTheDocument();
    expect(screen.getByText('Para el aula')).toBeInTheDocument();

    const url = catalogCalls(fetch)[0].searchParams;
    expect(Object.fromEntries(url)).toMatchObject({ category: 'utiles', minPrice: '1', maxPrice: '5', tag: 'oferta', available: 'true', sort: 'precio-asc' });

    await user.click(screen.getByRole('button', { name: 'Quitar filtro Oferta' }));
    await vi.waitFor(() => expect(screen.getByTestId('where').textContent).not.toContain('etiqueta'));
    expect(catalogCalls(fetch).at(-1).searchParams.get('tag')).toBeNull();
  });

  it('elegir una categoría en los filtros cambia la ruta', async () => {
    renderCatalog();
    const user = userEvent.setup();
    await screen.findByText('Cuaderno 100 hojas');
    const aside = screen.getByRole('complementary', { name: 'Filtros' });
    await user.click(within(aside).getByRole('button', { name: 'Arte' }));
    await vi.waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/categoria/arte'));
  });

  it('sin resultados lo dice; categoría inexistente muestra su aviso', async () => {
    renderCatalog('/?q=zzz', () => jsonResponse(PAGE([])));
    expect(await screen.findByText('No encontramos productos con esos filtros')).toBeInTheDocument();
  });

  it('categoría inexistente (404) muestra su aviso', async () => {
    renderCatalog('/categoria/nada', () => jsonResponse({ error: { code: 'CATEGORY_NOT_FOUND', message: 'Categoría no encontrada.' } }, 404));
    expect(await screen.findByText('Categoría no encontrada')).toBeInTheDocument();
  });

  it('stock en vivo: una venta que agota el producto cambia la tarjeta sin recargar', async () => {
    const fetch = renderCatalog('/', () => jsonResponse(PAGE([item({ lastUnits: true, stock: 1 })])));
    await screen.findByText('Cuaderno 100 hojas');
    const calls = catalogCalls(fetch).length;
    await act(async () => {}); // el socket se carga aparte

    act(() => serverEmit('stock:updated', { productId: 'p1', variantId: 'v1', stock: 0, productStock: 0, lastUnits: false, productLastUnits: false }));
    const card = screen.getByRole('link', { name: 'Cuaderno 100 hojas' }).closest('article');
    expect(within(card).getByText('Agotado')).toBeInTheDocument();
    expect(within(card).queryByText('Últimas unidades')).not.toBeInTheDocument();
    expect(catalogCalls(fetch)).toHaveLength(calls);
  });
});
