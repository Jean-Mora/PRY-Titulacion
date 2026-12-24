import { lazy } from 'react';

/**
 * Pantallas del panel ya construidas, cargadas bajo demanda (cada una es un
 * archivo .js aparte). Las secciones que no están aquí muestran UpcomingPage.
 *
 * Optimización de carga (incremento 6): el mismo import() sirve para
 * precargar. AdminLayout llama a prefetchAdminPage al pasar el mouse o
 * enfocar un enlace del menú, así la pantalla ya está descargada al hacer clic.
 * El navegador guarda el resultado: precargar dos veces no repite la descarga.
 */
const LOADERS = {
  '': () => import('../pages/admin/DashboardPage.jsx'),
  categorias: () => import('../pages/admin/categories/CategoriesPage.jsx'),
  productos: () => import('../pages/admin/products/ProductsPage.jsx'),
  'productos/nuevo': () => import('../pages/admin/products/ProductFormPage.jsx'),
  'productos/:id': () => import('../pages/admin/products/ProductFormPage.jsx'),
  'productos/importar': () => import('../pages/admin/products/ImportCsvPage.jsx'),
  venta: () => import('../pages/admin/inventory/QuickSalePage.jsx'),
  inventario: () => import('../pages/admin/inventory/MovementsPage.jsx'),
  'kardex/:id': () => import('../pages/admin/inventory/KardexPage.jsx'),
  cotizaciones: () => import('../pages/admin/quotations/QuotationsPage.jsx'),
  'cotizaciones/nueva': () => import('../pages/admin/quotations/QuotationEditor.jsx'),
  'cotizaciones/:id': () => import('../pages/admin/quotations/QuotationEditor.jsx'),
  reportes: () => import('../pages/admin/reports/ReportsPage.jsx'),
};

export const ADMIN_PAGES = Object.fromEntries(Object.entries(LOADERS).map(([path, load]) => [path, lazy(load)]));

const prefetched = new Set();

/** Descarga por adelantado el código de una sección (sin mostrarla). */
export function prefetchAdminPage(path) {
  const load = LOADERS[path];
  if (!load || prefetched.has(path)) return;
  // Con "ahorro de datos" activo en el celular no se descarga nada por adelantado.
  if (typeof navigator !== 'undefined' && navigator.connection?.saveData) return;
  prefetched.add(path);
  load().catch(() => prefetched.delete(path)); // si falla, se reintenta al navegar
}
