import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import ReportsPage from './ReportsPage.jsx';
import { setToken } from '../../../api/http.js';
import { coverageInfo, formatHours, resolvePeriod, toCsv, todayEC } from '../../../utils/reports.js';
import { jsonResponse, mockFetch, renderWithProviders } from '../../../test/utils.jsx';

afterEach(() => vi.unstubAllGlobals());

const CAT = { _id: 'c1', name: 'Escritura' };

const TOP = {
  from: '2026-11-24', to: '2026-12-23', days: 30,
  summary: { units: 15, sales: 4, products: 2, revenue: 8.1, unitsWithoutPrice: 0 },
  items: [
    {
      productId: 'p1', sku: 'ESF-BIC', name: 'Esferográfico BIC', category: CAT, units: 12, sales: 2, quotationUnits: 12, revenue: 3.6, unitsWithoutPrice: 0,
      stock: -4, perDay: 0.4, coverageDays: 0, rotation: null,
      variants: [{ variantId: 'v1', sku: 'ESF-BIC-AZ', label: 'Azul', units: 12 }],
    },
    {
      productId: 'p2', sku: 'CUA-100', name: 'Cuaderno 100 hojas', category: null, units: 3, sales: 2, quotationUnits: 1, revenue: 4.5, unitsWithoutPrice: 0,
      stock: 20, perDay: 0.1, coverageDays: 200, rotation: 0.14,
      variants: [{ variantId: 'v9', sku: 'CUA-100', label: 'Única', units: 3 }],
    },
  ],
};

const LOW = {
  items: [
    { productId: 'p1', variantId: 'v1', sku: 'ESF-BIC-AZ', name: 'Esferográfico BIC', label: 'Azul', stock: -4, stockMin: 5, missing: 9, category: CAT },
    { productId: 'p3', variantId: 'v3', sku: 'LAP-HB', name: 'Lápiz HB', label: 'Única', stock: 2, stockMin: 5, missing: 3, category: null },
  ],
  summary: { variants: 2, outOfStock: 1 },
};

const NOSALES = {
  days: 30, since: '2026-11-23',
  summary: { products: 2, units: 15, value: 22.5 },
  items: [
    { productId: 'p4', sku: 'MOC-01', name: 'Mochila escolar', category: null, stock: 3, value: 18, lastSaleAt: '2026-10-01T15:00:00Z', daysWithoutSale: 83 },
    { productId: 'p5', sku: 'COM-01', name: 'Compás', category: CAT, stock: 12, value: 4.5, lastSaleAt: null, daysWithoutSale: 120 },
  ],
};

const CONV = {
  from: '2026-11-24', to: '2026-12-23', total: 6,
  byStatus: { recibida: 1, confirmada: 2, vendida: 2, cancelada: 1 },
  conversionRate: 33.3, closedRate: 66.7, quotedAmount: 40, soldAmount: 15.6, averageHoursToSale: 30,
};

function LocationProbe() {
  const { search } = useLocation();
  return <output data-testid="search">{search}</output>;
}

function renderAt(route, routes = {}) {
  setToken('t');
  const fetch = mockFetch({
    'GET /api/auth/me': () => jsonResponse({ user: { name: 'Ana', role: 'admin' } }),
    'GET /api/categories': () => jsonResponse({ items: [CAT] }),
    'GET /api/reports/mas-vendidos': () => jsonResponse(TOP),
    'GET /api/reports/stock-minimo': () => jsonResponse(LOW),
    'GET /api/reports/sin-movimiento': () => jsonResponse(NOSALES),
    'GET /api/reports/conversion': () => jsonResponse(CONV),
    ...routes,
  });
  renderWithProviders(
    <Routes>
      <Route path="/admin/reportes" element={<><ReportsPage /><LocationProbe /></>} />
    </Routes>,
    { route },
  );
  return fetch;
}

const callsTo = (fetch, path) =>
  fetch.mock.calls.map(([u]) => new URL(u, 'http://x')).filter((u) => u.pathname === path);

describe('utils/reports', () => {
  it('arma el período: preset, rango válido y rango al revés', () => {
    expect(resolvePeriod({}, '2026-12-23')).toEqual({ id: '30', from: '2026-11-24', to: '2026-12-23', days: 30 });
    expect(resolvePeriod({ periodo: '7' }, '2026-03-02')).toMatchObject({ from: '2026-02-24', to: '2026-03-02' });
    expect(resolvePeriod({ periodo: 'rango', desde: '2026-12-01', hasta: '2026-12-10' })).toMatchObject({ id: 'rango', days: 10 });
    expect(resolvePeriod({ periodo: 'rango', desde: '2026-12-10', hasta: '2026-12-01' }, '2026-12-23')).toMatchObject({ id: 'rango', from: '2026-11-24' });
  });

  it('"hoy" es la fecha de Ecuador, no la UTC', () => {
    // 23 dic. 03:00 UTC = 22 dic. 22:00 en Ecuador.
    expect(todayEC(new Date('2026-12-23T03:00:00Z'))).toBe('2026-12-22');
  });

  it('cobertura, horas y CSV para Excel', () => {
    expect(coverageInfo(0, -4)).toEqual({ text: 'Sin stock', tone: 'danger' });
    expect(coverageInfo(0, 1)).toEqual({ text: 'Menos de 1 día', tone: 'danger' });
    expect(coverageInfo(10, 5)).toMatchObject({ tone: 'warning' });
    expect(coverageInfo(40, 5)).toEqual({ text: '40 días', tone: 'neutral' });
    expect(formatHours(null)).toBe('—');
    expect(formatHours(5)).toBe('5 h');
    expect(formatHours(72)).toBe('3 días');
    expect(toCsv([{ a: 'Lápiz; HB', b: 1.5 }], [{ header: 'Nombre', value: (r) => r.a }, { header: 'Valor', value: (r) => r.b }])).toBe('Nombre;Valor\r\n"Lápiz; HB";1,5');
  });
});

describe('ReportsPage', () => {
  it('abre en más vendidos con los últimos 30 días y muestra cifras, gráfico y cobertura', async () => {
    const fetch = renderAt('/admin/reportes');
    expect(await screen.findByRole('tab', { name: /Más vendidos/ })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('Unidades vendidas')).toBeInTheDocument();

    const [call] = callsTo(fetch, '/api/reports/mas-vendidos');
    const today = todayEC();
    expect(call.searchParams.get('to')).toBe(today);
    expect(call.searchParams.get('from')).toBe(resolvePeriod({}, today).from);
    expect(call.searchParams.get('limit')).toBe('20');

    const chart = screen.getByRole('figure');
    expect(within(chart).getByLabelText(/Esferográfico BIC: 12 unidades/)).toBeInTheDocument();

    const table = screen.getByRole('table', { name: 'Productos más vendidos' });
    const bic = within(table).getByRole('link', { name: 'Esferográfico BIC' }).closest('tr');
    expect(within(bic).getByText('−4')).toBeInTheDocument(); // stock negativo
    expect(within(bic).getByText('Sin stock')).toBeInTheDocument();
    expect(within(bic).getByText('Azul 12')).toBeInTheDocument(); // desglose por variante
    const cua = within(table).getByRole('link', { name: 'Cuaderno 100 hojas' }).closest('tr');
    expect(within(cua).getByText('200 días')).toBeInTheDocument();
    expect(within(cua).getByText('0,1×')).toBeInTheDocument();
    expect(within(bic).getByText('Sin datos')).toBeInTheDocument(); // rotación null

    // Ingresos con el precio guardado en cada venta.
    expect(screen.getByText('Ingresos').nextSibling).toHaveTextContent('$8,10');
    expect(within(bic).getByText('$3,60')).toBeInTheDocument();
    expect(screen.queryByText(/antes de que se guardara el precio/)).not.toBeInTheDocument();
  });

  it('ingresos parciales: avisa cuántas unidades no tienen precio y marca cada fila', async () => {
    renderAt('/admin/reportes', {
      'GET /api/reports/mas-vendidos': () =>
        jsonResponse({
          ...TOP,
          summary: { ...TOP.summary, revenue: 3.6, unitsWithoutPrice: 3 },
          items: [TOP.items[0], { ...TOP.items[1], revenue: null, unitsWithoutPrice: 3 }],
        }),
    });
    expect(await screen.findByText(/3 unidades se vendieron antes de que se guardara el precio/)).toBeInTheDocument();
    expect(screen.getByText('parcial (ver aviso)')).toBeInTheDocument();
    const cua = screen.getByRole('link', { name: 'Cuaderno 100 hojas' }).closest('tr');
    expect(within(cua).getByText('Sin precio')).toBeInTheDocument();
  });

  it('sin ningún precio guardado los ingresos se muestran como "—", no como $0', async () => {
    renderAt('/admin/reportes', {
      'GET /api/reports/mas-vendidos': () =>
        jsonResponse({ ...TOP, summary: { ...TOP.summary, revenue: null, unitsWithoutPrice: 15 }, items: TOP.items.map((i) => ({ ...i, revenue: null, unitsWithoutPrice: i.units })) }),
    });
    expect(await screen.findByText('ventas sin precio guardado')).toBeInTheDocument();
    expect(screen.getByText('Ingresos').nextSibling).toHaveTextContent('—');
    expect(screen.queryByText('$0,00')).not.toBeInTheDocument();
  });

  it('el período y la categoría van a la URL y a la API', async () => {
    const user = userEvent.setup();
    const fetch = renderAt('/admin/reportes');
    await screen.findByText('Unidades vendidas');

    await user.click(screen.getByRole('button', { name: '7 días' }));
    expect(screen.getByTestId('search')).toHaveTextContent('periodo=7');
    await screen.findByRole('button', { name: '7 días', pressed: true });

    await user.selectOptions(await screen.findByLabelText('Categoría'), 'c1');
    expect(screen.getByTestId('search')).toHaveTextContent('categoria=c1');
    const last = callsTo(fetch, '/api/reports/mas-vendidos').at(-1);
    expect(last.searchParams.get('categoryId')).toBe('c1');
    expect(last.searchParams.get('from')).toBe(resolvePeriod({ periodo: '7' }).from);
  });

  it('rango personalizado: usa las fechas elegidas', async () => {
    const fetch = renderAt('/admin/reportes?periodo=rango&desde=2026-12-01&hasta=2026-12-10');
    await screen.findByText('Unidades vendidas');
    expect(screen.getByLabelText('Desde')).toHaveValue('2026-12-01');
    const [call] = callsTo(fetch, '/api/reports/mas-vendidos');
    expect(call.searchParams.get('from')).toBe('2026-12-01');
    expect(call.searchParams.get('to')).toBe('2026-12-10');
  });

  it('stock mínimo: lista para reponer, sin período', async () => {
    const user = userEvent.setup();
    const fetch = renderAt('/admin/reportes');
    await screen.findByText('Unidades vendidas');
    await user.click(screen.getByRole('tab', { name: /Stock mínimo/ }));

    const table = await screen.findByRole('table', { name: /stock mínimo/ });
    expect(screen.queryByRole('group', { name: 'Período' })).not.toBeInTheDocument();
    expect(screen.getByText('Unidades para llegar al mínimo').nextSibling).toHaveTextContent('12');
    const bic = within(table).getByRole('link', { name: 'Esferográfico BIC · Azul' });
    expect(bic).toHaveAttribute('href', '/admin/kardex/p1?variante=v1');
    expect(within(bic.closest('tr')).getByText('+9')).toBeInTheDocument();
    expect(within(table).getByRole('link', { name: 'Lápiz HB' })).toBeInTheDocument(); // sin "· Única"
    expect(callsTo(fetch, '/api/reports/stock-minimo')[0].searchParams.has('from')).toBe(false);
  });

  it('sin movimiento: días en la URL, valor al costo y "Nunca vendido"', async () => {
    const user = userEvent.setup();
    const fetch = renderAt('/admin/reportes?reporte=sin-movimiento');
    const table = await screen.findByRole('table', { name: /Productos sin ventas en los últimos 30 días/ });
    expect(within(table).getByText('Nunca vendido')).toBeInTheDocument();
    expect(screen.getByText('$22,50')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Sin ventas en los últimos'), '90');
    expect(screen.getByTestId('search')).toHaveTextContent('dias=90');
    expect(callsTo(fetch, '/api/reports/sin-movimiento').at(-1).searchParams.get('days')).toBe('90');
  });

  it('cotizaciones: tasas en %, montos y estados; null se muestra como "—"', async () => {
    renderAt('/admin/reportes?reporte=conversion');
    expect(await screen.findByText('33,3 %')).toBeInTheDocument();
    expect(screen.getByText('66,7 %')).toBeInTheDocument();
    expect(screen.getByText('$15,60')).toBeInTheDocument();
    expect(screen.getByText('30 h')).toBeInTheDocument();
    expect(screen.getByLabelText(/Vendida: 2 cotizaciones/)).toBeInTheDocument();
    expect(screen.getByText(/3 cotizaciones siguen abiertas/)).toBeInTheDocument();
  });

  it('cotizaciones sin datos cerrados: muestra "—" y no 0 %', async () => {
    renderAt('/admin/reportes?reporte=conversion', {
      'GET /api/reports/conversion': () =>
        jsonResponse({ ...CONV, total: 1, byStatus: { recibida: 1, confirmada: 0, vendida: 0, cancelada: 0 }, conversionRate: 0, closedRate: null, soldAmount: 0, averageHoursToSale: null }),
    });
    expect(await screen.findByText('aún no hay cotizaciones cerradas')).toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(2);
  });

  it('muestra el error del servidor con reintento', async () => {
    renderAt('/admin/reportes', {
      'GET /api/reports/mas-vendidos': () => jsonResponse({ error: { code: 'VALIDATION_ERROR', message: 'La fecha "desde" es posterior a "hasta"' } }, 400),
    });
    expect(await screen.findByText(/posterior a/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });
});
