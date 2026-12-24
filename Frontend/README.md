# Frontend — Papelería Jean-Fabri

Aplicación de página única (SPA) en React con dos zonas:

- **Catálogo público** (`/`, `/categoria/:slug`, `/producto/:slug`), abierto a cualquier visitante.
- **Panel de administración** (`/admin/*`), protegido por JWT y rol (`admin`, `vendedor`).

Basado en el documento *Arquitectura del Frontend* (Documentacion/Arquitectura_Frontend_Jean-Fabri.pdf).
El avance por incremento y cada archivo agregado se registran en [docs/BITACORA.md](docs/BITACORA.md).

> Nota: la arquitectura nombra esta carpeta `client/`; en este repositorio se llama `Frontend/`.

## Tecnologías

| Elemento | Tecnología | Versión |
|---|---|---|
| Biblioteca de UI | React (hooks) | 19.3 |
| Construcción | Vite | 8.3 |
| Estilos | Tailwind CSS (plugin `@tailwindcss/vite`) | 4.3 |
| Enrutamiento | React Router (`react-router`) | 8.5 |
| Pruebas | Vitest + Testing Library + jsdom | 5.1 |
| Tiempo real | socket.io-client | 4.8 |

## Puesta en marcha

Requisitos: Node.js 20 o superior.

```bash
npm install
```

Si necesitas cambiar algo de la tabla "Variables de entorno", crea `Frontend/.env` con esas
variables (es opcional: sin él, todo funciona con los valores por defecto). El `.env` vive solo en
tu computadora: git lo ignora y no hay plantilla en el repositorio.

```bash
npm run dev
```

La aplicación queda en http://localhost:5173. En desarrollo, Vite reenvía `/api` y `/socket.io`
al backend (`VITE_DEV_API_TARGET`, por defecto `http://localhost:3000`), así el frontend usa rutas
relativas igual que en producción detrás de CloudFront.

| Script | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo con recarga en caliente |
| `npm run build` | Genera `dist/` para subir a S3 |
| `npm run preview` | Sirve `dist/` localmente |
| `npm test` | Ejecuta las pruebas una vez |
| `npm run test:watch` | Pruebas en modo observación |

## Variables de entorno

| Variable | Uso |
|---|---|
| `VITE_API_URL` | URL base de la API. Vacía = rutas relativas (recomendado). |
| `VITE_DEV_API_TARGET` | Solo desarrollo: destino del proxy de Vite. |
| `VITE_WHATSAPP_NUMBER` | Número de la papelería para el botón de WhatsApp del pie (ej. `593991234567`). |

Todas son públicas: el frontend no guarda secretos.

## Estructura

```
Frontend/
├── index.html
├── vite.config.js           Plugins, proxy de /api y /socket.io, configuración de Vitest
├── docs/BITACORA.md         Registro de cambios por incremento
└── src/
    ├── main.jsx             Punto de entrada (ThemeProvider + Router + AuthProvider)
    ├── App.jsx              Rutas; el panel se carga con React.lazy
    ├── index.css            Tailwind, paleta de la marca, tipografía, foco, reduced-motion, variante dark
    ├── api/http.js          Único cliente HTTP: URL base, JWT, manejo de 401
    ├── api/                 auth.js, categories.js, products.js, movements.js, catalog.js, quotations.js, reports.js, socket.js (conexión única)
    ├── context/             AuthContext (sesión), ThemeContext (claro/oscuro/sistema)
    ├── hooks/               useAuth, useTheme, useFetch, useDebounce, useStockLive, useStockAlerts,
    │                        useInventorySettings, useFrequentProducts
    ├── components/          Icon (SVG), Button, Input, Select, Textarea, Modal, Badge, Alert, StockLevel,
    │                        Pagination, Spinner, EmptyState, ThemeToggle
    ├── layouts/             PublicLayout, AdminLayout
    ├── routes/              ProtectedRoute, adminRoutes (secciones, roles, menú), adminPages (pantallas diferidas y precarga)
    ├── pages/               catalog/ (CatalogPage, ProductDetailPage, components/), auth/, admin/ (categories/, products/, inventory/, quotations/, reports/, components/StockAlerts)
    ├── utils/               roles.js, format.js (USD es-EC), apiErrors.js, download.js, movements.js, whatsapp.js, quotations.js, reports.js
    └── test/                Configuración y utilidades de pruebas
```

### Convenciones

- Un componente usado en varias páginas va en `components/`; uno usado solo por una página va en la
  carpeta `components/` de esa página.
- Las páginas no llaman a `fetch`; usan las funciones de `api/`.
- `api/http.js` es el único lugar que conoce la URL base y el token.
- Las pruebas viven junto al archivo que prueban (`Archivo.test.jsx`).
- **Íconos:** solo SVG mediante `<Icon name="..." />` (`src/components/Icon.jsx`); nunca emojis.
- **Objetivos táctiles:** botones y enlaces de acción con al menos 44 px de alto (`min-h-11`);
  acciones de tabla con 36 px (`size="sm"`).
- **Tipografía:** títulos con `font-heading` (Rubik) — ya aplicado a `h1`–`h3` —; texto con Nunito Sans.

## Modo oscuro

Botón de tema (ícono de monitor / sol / luna) en el catálogo, el login y el panel. Cada clic pasa a
la siguiente opción: **sistema → claro → oscuro**. La preferencia se guarda en el navegador
(`localStorage.jf_theme`); "sistema" sigue al modo del sistema operativo.
Para estilos nuevos, agrega la variante `dark:` junto a cada color claro (ver `docs/BITACORA.md`).

## Contrato con el backend

Productos y categorías: ver la tabla de endpoints en `Backend/README.md`.

### Autenticación (incremento 1)

| Endpoint | Envía | Recibe |
|---|---|---|
| `POST /api/auth/login` | `{ email, password }` | `{ token, user }` |
| `GET /api/auth/me` | `Authorization: Bearer <token>` | `{ user }` (o el usuario directamente) |

`user = { _id, name, email, role: 'admin' | 'vendedor' }`.
Los errores se leen de `message`, `error` o `error.message` del cuerpo JSON.
Si el backend no devuelve `user` en el login, el frontend lo consulta con `/api/auth/me`.
