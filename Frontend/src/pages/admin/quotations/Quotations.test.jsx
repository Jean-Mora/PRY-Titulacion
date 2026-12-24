import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import QuotationsPage from './QuotationsPage.jsx';
import QuotationEditor from './QuotationEditor.jsx';
import { setToken } from '../../../api/http.js';
import { quotationMessage, quotationTotal, toWhatsAppNumber } from '../../../utils/quotations.js';
import { jsonResponse, mockFetch, renderWithProviders } from '../../../test/utils.jsx';

afterEach(() => vi.unstubAllGlobals());

const BIC = {
  _id: 'p1', sku: 'ESF-BIC', name: 'Esferográfico BIC', price: 0.3, stock: 10, active: true,
  variants: [
    { _id: 'v1', sku: 'ESF-BIC-AZ', label: 'Azul', stock: 8 },
    { _id: 'v2', sku: 'ESF-BIC-RO', label: 'Rojo', stock: 2 },
  ],
};

const Q = (over = {}) => ({
  _id: 'q1', code: 'COT-000001', customer: { name: 'María López', phone: '0991234567' },
  items: [
    { productId: 'p1', variantId: 'v1', sku: 'ESF-BIC-AZ', name: 'Esferográfico BIC', label: 'Azul', price: 0.3, quantity: 12, subtotal: 3.6, stock: 8 },
    { productId: 'p2', variantId: 'v9', sku: 'CUA-100', name: 'Cuaderno 100 hojas', label: 'Única', price: 1.5, quantity: 3, subtotal: 4.5, stock: 20 },
  ],
  total: 8.1, status: 'recibida', nextStatuses: ['confirmada', 'cancelada'],
  history: [{ status: 'recibida', at: '2026-12-23T15:00:00Z', user: { _id: 'u1', name: 'Luis' } }],
  createdBy: { _id: 'u1', name: 'Luis' }, createdAt: '2026-12-23T15:00:00Z', updatedAt: '2026-12-23T15:00:00Z',
  ...over,
});

function renderAt(route, routes = {}) {
  setToken('t');
  const fetch = mockFetch({
    'GET /api/auth/me': () => jsonResponse({ user: { name: 'Luis', role: 'vendedor' } }),
    'GET /api/products': () => jsonResponse({ items: [BIC], page: 1, pages: 1, total: 1 }),
    ...routes,
  });
  renderWithProviders(
    <Routes>
      <Route path="/admin/cotizaciones" element={<QuotationsPage />} />
      <Route path="/admin/cotizaciones/nueva" element={<QuotationEditor />} />
      <Route path="/admin/cotizaciones/:id" element={<QuotationEditor />} />
    </Routes>,
    { route },
  );
  return fetch;
}

const bodyOf = (fetch, method, path) =>
  JSON.parse(fetch.mock.calls.find(([u, init]) => init?.method === method && new URL(u, 'http://x').pathname === path)[1].body);

describe('utils/quotations', () => {
  it('convierte teléfonos de Ecuador al formato de wa.me', () => {
    expect(toWhatsAppNumber('099 123 4567')).toBe('593991234567');
    expect(toWhatsAppNumber('+593 99 123 4567')).toBe('593991234567');
    expect(toWhatsAppNumber('991234567')).toBe('593991234567');
    expect(toWhatsAppNumber('2601234')).toBe(''); // un fijo no recibe WhatsApp
  });

  it('suma en centavos y arma el mensaje con el detalle y el total', () => {
    expect(quotationTotal([{ price: 0.1, quantity: 3 }, { price: 0.2, quantity: 1 }])).toBe(0.5);
    const text = quotationMessage(Q());
    expect(text).toContain('Hola María');
    expect(text).toContain('COT-000001');
    expect(text).toContain('12 × Esferográfico BIC · Azul — $0,30 c/u = $3,60');
    expect(text).toContain('3 × Cuaderno 100 hojas — $1,50');
    expect(text).toContain('Total: $8,10');
  });
});

describe('QuotationsPage', () => {
  it('lista con código, cliente, unidades, total y estado; el filtro de estado llega a la API', async () => {
    const fetch = renderAt('/admin/cotizaciones?estado=recibida', {
      'GET /api/quotations': () => jsonResponse({ items: [Q()], page: 1, limit: 20, total: 1, pages: 1 }),
    });
    const row = (await screen.findByRole('link', { name: 'COT-000001' })).closest('tr');
    expect(within(row).getByText('María López')).toBeInTheDocument();
    expect(within(row).getByText('15')).toBeInTheDocument();
    expect(within(row).getByText('$8,10')).toBeInTheDocument();
    expect(within(row).getByText('Recibida')).toBeInTheDocument();
    const url = new URL(fetch.mock.calls.find(([u]) => String(u).includes('/api/quotations'))[0], 'http://x');
    expect(url.searchParams.get('status')).toBe('recibida');
    expect(screen.getByRole('button', { name: 'Recibida' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('QuotationEditor', () => {
  async function addBic(user, times = 1) {
    for (let i = 0; i < times; i += 1) {
      await user.type(screen.getByRole('combobox', { name: 'Agregar producto' }), 'bic');
      await user.click(await screen.findByRole('option', { name: /Esferográfico BIC/ }));
    }
  }

  it('valida cliente y productos antes de llamar a la API', async () => {
    const fetch = renderAt('/admin/cotizaciones/nueva');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Crear cotización' }));
    expect(screen.getByText('Escribe el nombre del cliente.')).toBeInTheDocument();
    expect(screen.getByText(/teléfono de 7 a 15 dígitos/)).toBeInTheDocument();
    expect(screen.getByText('Agrega al menos un producto.')).toBeInTheDocument();
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });

  it('crea: suma la misma variante, muestra el total y NO manda precios', async () => {
    const fetch = renderAt('/admin/cotizaciones/nueva', {
      'POST /api/quotations': () => jsonResponse({ quotation: Q({ _id: 'q9', code: 'COT-000009' }) }, 201),
      'GET /api/quotations/q9': () => jsonResponse({ quotation: Q({ _id: 'q9', code: 'COT-000009' }) }),
    });
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Nombre'), 'María López');
    await user.type(screen.getByLabelText('Celular (WhatsApp)'), '0991234567');
    await addBic(user, 2); // dos veces la misma variante → una fila con 2
    expect(screen.getByLabelText('Cantidad de Esferográfico BIC · Azul')).toHaveValue(2);
    await user.click(screen.getByRole('button', { name: 'Sumar 1 a Esferográfico BIC · Azul' }));
    expect(screen.getByText('$0,90', { selector: 'span.font-heading' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Crear cotización' }));
    expect(await screen.findByText('Cotización COT-000009 creada.')).toBeInTheDocument();
    expect(bodyOf(fetch, 'POST', '/api/quotations')).toEqual({
      customer: { name: 'María López', phone: '0991234567' },
      items: [{ productId: 'p1', variantId: 'v1', quantity: 3 }],
    });
  });

  it('avisa si la cantidad supera el stock (se puede cotizar igual)', async () => {
    renderAt('/admin/cotizaciones/nueva');
    const user = userEvent.setup();
    await addBic(user);
    await user.selectOptions(screen.getByLabelText('Variante de Esferográfico BIC'), 'v2');
    await user.click(screen.getByRole('button', { name: 'Sumar 1 a Esferográfico BIC · Rojo' }));
    await user.click(screen.getByRole('button', { name: 'Sumar 1 a Esferográfico BIC · Rojo' }));
    expect(screen.getByText('Stock actual 2: faltan 1 u.')).toBeInTheDocument();
  });

  it('detalle: enlace de WhatsApp al celular del cliente con el detalle, historial y estados', async () => {
    renderAt('/admin/cotizaciones/q1', { 'GET /api/quotations/q1': () => jsonResponse({ quotation: Q() }) });
    const link = await screen.findByRole('link', { name: /Enviar por WhatsApp/ });
    const href = link.getAttribute('href');
    expect(href.startsWith('https://wa.me/593991234567?text=')).toBe(true);
    expect(decodeURIComponent(href.split('text=')[1])).toContain('Total: $8,10');
    expect(screen.getByRole('heading', { name: 'Historial' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Confirmar/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Marcar como vendida/ })).not.toBeInTheDocument();
  });

  it('con cambios sin guardar no deja enviar ni cambiar el estado', async () => {
    renderAt('/admin/cotizaciones/q1', { 'GET /api/quotations/q1': () => jsonResponse({ quotation: Q() }) });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Sumar 1 a Cuaderno 100 hojas' }));
    expect(screen.getByRole('link', { name: /Enviar por WhatsApp/ })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: /Confirmar/ })).toBeDisabled();
    expect(screen.getAllByText('Guarda los cambios antes de enviarla.').length).toBeGreaterThan(0);
  });

  it('confirmar manda PATCH de estado; vender pide confirmación y avisa del stock negativo', async () => {
    const fetch = renderAt('/admin/cotizaciones/q1', {
      'GET /api/quotations/q1': () => jsonResponse({ quotation: Q() }),
      'GET /api/movements/settings': () => jsonResponse({ allowNegativeStock: true }),
      'PATCH /api/quotations/q1/status': (_u, init) => {
        const { status } = JSON.parse(init.body);
        return jsonResponse({ quotation: Q({ status, nextStatuses: status === 'confirmada' ? ['vendida', 'cancelada'] : [] }) });
      },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Confirmar/ }));
    expect(await screen.findByText('Cotización confirmada.')).toBeInTheDocument();
    expect(bodyOf(fetch, 'PATCH', '/api/quotations/q1/status')).toEqual({ status: 'confirmada' });

    await user.click(screen.getByRole('button', { name: /Marcar como vendida/ }));
    const dialog = screen.getByRole('dialog', { name: 'Vender COT-000001' });
    expect(within(dialog).getByText('Stock actual: 8. Quedará en negativo.')).toBeInTheDocument(); // 12 azules con 8
    await user.click(within(dialog).getByRole('button', { name: 'Sí, registrar la venta' }));
    expect(await screen.findByText(/Venta registrada: se descontó del inventario \(referencia COT-000001\)/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar cambios' })).not.toBeInTheDocument(); // vendida = solo lectura
  });

  it('una cotización vendida es de solo lectura', async () => {
    renderAt('/admin/cotizaciones/q1', { 'GET /api/quotations/q1': () => jsonResponse({ quotation: Q({ status: 'vendida', nextStatuses: [] }) }) });
    await screen.findByText('COT-000001');
    expect(screen.queryByRole('combobox', { name: 'Agregar producto' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Nombre')).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Quitar/ })).not.toBeInTheDocument();
  });

  it('si otra persona la cambió (409 QUOTATION_CHANGED) recarga y lo avisa', async () => {
    let loads = 0;
    renderAt('/admin/cotizaciones/q1', {
      'GET /api/quotations/q1': () => {
        loads += 1;
        return jsonResponse({ quotation: Q() });
      },
      'PATCH /api/quotations/q1': () => jsonResponse({ error: { code: 'QUOTATION_CHANGED', message: 'Cambió.' } }, 409),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Sumar 1 a Cuaderno 100 hojas' }));
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText(/Otra persona cambió esta cotización/)).toBeInTheDocument();
    await vi.waitFor(() => expect(loads).toBe(2));
  });
});
