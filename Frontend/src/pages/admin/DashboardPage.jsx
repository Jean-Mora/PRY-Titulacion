import { Link } from 'react-router';
import { useAuth } from '../../hooks/useAuth.js';
import { menuForRole } from '../../routes/adminRoutes.js';
import { prefetchAdminPage } from '../../routes/adminPages.js';
import { ROLE_LABELS } from '../../utils/roles.js';
import Icon from '../../components/Icon.jsx';
import StockAlerts from './components/StockAlerts.jsx';

const DESCRIPTIONS = {
  venta: 'Registra ventas de mostrador.',
  cotizaciones: 'Arma presupuestos y envíalos por WhatsApp.',
  productos: 'Catálogo, variantes y precios.',
  'productos/importar': 'Carga masiva desde un archivo CSV.',
  categorias: 'Agrupa los productos del catálogo.',
  inventario: 'Entradas, salidas y ajustes de stock.',
  reportes: 'Más vendidos, stock mínimo, sin movimiento y cotizaciones.',
  usuarios: 'Cuentas de administradores y vendedores.',
};

/**
 * Panel de inicio (/admin): saludo, alertas de stock mínimo en vivo
 * (evento stock:low, incremento 3) y accesos rápidos según el rol.
 */
export default function DashboardPage() {
  const { user } = useAuth();
  const shortcuts = menuForRole(user.role).filter((s) => s.path !== '');
  const firstName = (user.name ?? user.email ?? '').split(/[\s@]/)[0];

  return (
    <div className="mx-auto max-w-5xl animate-fade-in">
      <header>
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl dark:text-slate-100">Hola, {firstName}</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Sesión como <strong className="font-semibold text-slate-800 dark:text-slate-200">{ROLE_LABELS[user.role] ?? user.role}</strong>. Elige una sección para empezar.
        </p>
      </header>

      <StockAlerts />

      <h2 className="mt-8 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Accesos rápidos</h2>
      <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shortcuts.map((s) => (
          <li key={s.path}>
            <Link
              to={`/admin/${s.path}`}
              onMouseEnter={() => prefetchAdminPage(s.path)}
              onFocus={() => prefetchAdminPage(s.path)}
              onTouchStart={() => prefetchAdminPage(s.path)}
              className="group flex h-full items-start gap-3.5 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:ring-brand-400 dark:bg-slate-900 dark:ring-slate-800 dark:hover:ring-brand-600"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 transition-colors duration-150 group-hover:bg-brand-700 group-hover:text-white dark:bg-brand-950 dark:text-brand-300">
                <Icon name={s.icon} className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block font-semibold text-slate-900 dark:text-slate-100">{s.label}</span>
                <span className="mt-0.5 block text-sm text-slate-500 dark:text-slate-400">{DESCRIPTIONS[s.path]}</span>
              </span>
              <Icon name="chevronRight" className="ml-auto mt-3 h-4 w-4 text-slate-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-brand-600 dark:text-slate-600" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
