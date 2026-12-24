# Bitácora del frontend

Registro de lo que se agrega en cada incremento del plan, con el motivo de cada decisión.
Cada entrada indica la fecha, la rama y los archivos afectados.

| Semanas | Incremento | Estado |
|---|---|---|
| 1–2 | 1. Arquitectura y autenticación | ✅ Completado (pendiente integración con el backend real) |
| 3–4 | 2. Productos e importación | ✅ Completado: CRUD, modo oscuro, interfaz, importación CSV e imagen (probado contra el backend real) |
| 5–6 | 3. Inventario | ✅ Frontend completo: venta rápida, movimientos, kárdex, stock en vivo y alertas (probado contra el backend real) |
| 7–8 | 4. Catálogo público | ✅ Frontend completo: cuadrícula, búsqueda, filtros en la URL, detalle con WhatsApp y stock en vivo (probado contra el backend real) |
| 9 | 5. Cotizaciones | ✅ Frontend completo: listado, editor, estados, venta con salida de inventario y envío por WhatsApp (probado contra el backend real) |
| 10 | 6. Reportes y validación | ✅ Frontend completo: cuatro reportes con gráficos y CSV, y optimización de carga (probado contra el backend real) |
| 11 | 7. Go-Live | Pendiente |

---

## Incremento 1 — Arquitectura y autenticación (semanas 1–2)

- **Fecha:** 8 de noviembre de 2026
- **Rama:** `inc-1/auth` (se fusiona a `main` al cierre del incremento, según el plan)
- **Entregable del plan:** Proyecto Vite + Tailwind, AuthContext, LoginPage, ProtectedRoute, layouts.

### 1. Proyecto base (Vite + React + Tailwind)

| Archivo | Qué se agregó |
|---|---|
| `package.json` | Dependencias: `react`, `react-dom`, `react-router`. Desarrollo: `vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite`, `vitest`, `jsdom`, `@testing-library/*`. Scripts `dev`, `build`, `preview`, `test`. |
| `vite.config.js` | Plugins de React y Tailwind. Proxy de `/api` y `/socket.io` (con WebSocket) hacia el backend en desarrollo. Configuración de Vitest (jsdom). |
| `index.html` | Documento base en español, meta de descripción y color de tema. |
| `src/index.css` | Importa Tailwind v4 y define la paleta de la marca (`brand-*` azul, `accent-*` amarillo). |
| `src/main.jsx` | Monta la app dentro de `BrowserRouter` y `AuthProvider`. |
| `.env.example` | `VITE_API_URL`, `VITE_DEV_API_TARGET`, `VITE_WHATSAPP_NUMBER`. |
| `.gitignore` | Excluye `node_modules/`, `dist/`, `.env`. |

**Decisiones**
- Tailwind v4 se integra con el plugin de Vite; ya no necesita `tailwind.config.js` ni PostCSS.
  Los colores propios se declaran en `@theme` dentro de `index.css`.
- Se usa el paquete `react-router` (en v7+ reemplaza a `react-router-dom`).
- El proxy de desarrollo replica lo que hará CloudFront en producción: el frontend llama siempre a
  rutas relativas (`/api/...`) y no hay problemas de CORS.

### 2. Comunicación con el backend (`src/api/`)

| Archivo | Qué se agregó |
|---|---|
| `api/http.js` | Cliente HTTP único. Agrega `Authorization: Bearer <token>`, serializa JSON, convierte errores en `ApiError` (con `status` y mensaje del backend), traduce fallos de red a un mensaje claro y, ante un **401 con token**, borra el token y avisa a la sesión. Guarda el token en `localStorage` (`jf_token`). |
| `api/auth.js` | `login(email, password)` → `POST /api/auth/login`; `me()` → `GET /api/auth/me`. |

**Decisiones**
- Un 401 **sin** token (credenciales incorrectas en el login) no cierra sesión; solo se muestra el error.
- `http.js` no depende de React: avisa del 401 mediante `onUnauthorized(handler)`, que registra el `AuthContext`.

### 3. Sesión (`AuthContext` + `useAuth`)

| Archivo | Qué se agregó |
|---|---|
| `context/AuthContext.jsx` | Guarda `user` y `status` (`loading` / `authenticated` / `anonymous`). Al recargar, si hay token, consulta `/api/auth/me`. Expone `login()` y `logout()`. Se suscribe a los 401 de la API para cerrar sesión. |
| `hooks/useAuth.js` | Acceso a la sesión; lanza error si se usa fuera del `AuthProvider`. |
| `utils/roles.js` | Constantes `ROLES` (`admin`, `vendedor`), etiquetas en español y `hasRole(user, roles)`. |

### 4. Protección de rutas

| Archivo | Qué se agregó |
|---|---|
| `routes/ProtectedRoute.jsx` | Mientras valida la sesión muestra un spinner; sin sesión redirige a `/admin/login` recordando la ruta pedida; con sesión pero sin rol muestra "Acceso restringido". Funciona como ruta envolvente (`<Outlet/>`) o envolviendo un elemento. |
| `routes/adminRoutes.js` | Tabla única de secciones del panel (ruta, etiqueta, ícono, roles, incremento). La usan `App.jsx` (rutas y permisos), `AdminLayout` (menú) y `DashboardPage` (accesos rápidos). |

**Permisos por sección** (de la tabla de rutas de la arquitectura)

| Ruta | Roles |
|---|---|
| `/admin`, `/admin/venta`, `/admin/cotizaciones`, `/admin/productos`, `/admin/kardex/:id` | admin, vendedor |
| `/admin/productos/importar`, `/admin/categorias`, `/admin/inventario`, `/admin/reportes`, `/admin/usuarios` | admin |

La validación en el cliente es solo experiencia de usuario; el backend vuelve a validar el rol en cada endpoint.

### 5. Componentes reutilizables (`src/components/`)

| Componente | Uso |
|---|---|
| `Button.jsx` | Variantes `primary`, `secondary`, `danger`, `ghost`; tamaños; estado `loading`. |
| `Input.jsx` | Etiqueta, ayuda y error asociados con `aria-describedby` / `aria-invalid`. |
| `Spinner.jsx` | Indicador de carga; modo pantalla completa. |
| `EmptyState.jsx` | Mensajes de "sin datos", "sin permiso" y secciones por construir. |

Los demás componentes de la arquitectura (`Select`, `Modal`, `Table`, `Pagination`, `Badge`, `Toast`)
se agregan en el incremento en que una pantalla los necesite.

### 6. Layouts

| Archivo | Qué se agregó |
|---|---|
| `layouts/PublicLayout.jsx` | Encabezado fijo con logo, buscador (maquetado; la lógica llega en el incremento 4) y enlace "Ingresar"; pie con botón de WhatsApp si `VITE_WHATSAPP_NUMBER` está definido. Mobile-first. |
| `layouts/AdminLayout.jsx` | Menú lateral filtrado por rol (cajón deslizable en móvil), barra superior con nombre, rol y "Cerrar sesión". |

### 7. Páginas y rutas

| Archivo | Qué se agregó |
|---|---|
| `App.jsx` | Rutas públicas y del panel. `LoginPage`, `AdminLayout` y las páginas del panel se cargan con `React.lazy` (división de código por zona). |
| `pages/auth/LoginPage.jsx` | Formulario con validación en el cliente, mensajes para 401/400 (credenciales), 429 (límite de intentos) y servidor caído. Tras ingresar vuelve a la ruta que se había pedido. Si ya hay sesión, redirige al panel. |
| `pages/admin/DashboardPage.jsx` | Saludo, rol, espacio para alertas de stock (incremento 3) y accesos rápidos según el rol. |
| `pages/admin/UpcomingPage.jsx` | Marcador para secciones de incrementos posteriores; indica en qué incremento se construyen. |
| `pages/catalog/CatalogPage.jsx` | Página del catálogo dentro de `PublicLayout` (contenido real en el incremento 4). |
| `pages/NotFoundPage.jsx` | Página 404. |

**Resultado de la división de código** (`npm run build`): el catálogo descarga `index-*.js` (≈86 kB gzip);
el login y el panel van en archivos aparte (`LoginPage`, `AdminLayout`, `DashboardPage`), que solo se
descargan al entrar a `/admin`.

### 8. Pruebas (Vitest)

| Archivo | Qué verifica |
|---|---|
| `api/http.test.js` | JWT en cabecera, JSON, mensajes de error del backend, 401 con y sin token, fallo de red. |
| `routes/ProtectedRoute.test.jsx` | Redirección sin sesión, acceso con rol, "Acceso restringido" sin rol, token inválido. |
| `pages/auth/LoginPage.test.jsx` | Validación de campos, login exitoso (guarda token y entra al panel), credenciales incorrectas. |
| `layouts/AdminLayout.test.jsx` | Menú completo para admin y restringido para vendedor. |
| `test/setup.js`, `test/utils.jsx` | Matchers de jest-dom, limpieza entre pruebas, `mockFetch` y `renderWithProviders`. |

Resultado: **4 archivos, 15 pruebas, todas pasan.**

### 9. Verificación manual

- `/admin/productos` sin sesión → redirige a `/admin/login`.
- Login sin backend → "El servidor no está disponible…".
- Login (respuesta simulada como vendedor) → vuelve a `/admin/productos`; el menú muestra solo
  Panel, Venta rápida, Cotizaciones y Productos.
- Vista móvil (390 px): el menú del panel se abre como cajón.

### Pendiente para cerrar el incremento

- Probar el login contra el backend real (`POST /api/auth/login`, `GET /api/auth/me`) y ajustar
  `api/auth.js` si el formato de respuesta difiere del contrato del README.
- Revisión con el propietario de la papelería.

---

## Incremento 2 — Productos e importación (semanas 3–4) · parte 1: CRUD + modo oscuro

- **Fecha:** 13 de noviembre de 2026
- **Rama:** `inc-2/products`
- **Entregable del plan:** admin/products, admin/categories, ImportCsvPage.
  En esta parte: **pantallas de categorías y productos** (listar, crear, editar, eliminar) y
  **modo oscuro** (pedido adicional, no estaba en el plan). Queda ImportCsvPage y la imagen.

### 1. Modo oscuro

| Archivo | Qué se agregó |
|---|---|
| `src/index.css` | `@custom-variant dark` (Tailwind v4): `dark:` se activa con la clase `dark` en `<html>`. `color-scheme` para que barras de scroll y selects nativos también cambien. Tonos `brand-300/400/900/950`. |
| `index.html` | Script corto en `<head>` que aplica el tema **antes** de que cargue React (evita el destello blanco). Dos `theme-color` (claro/oscuro) para la barra del navegador en el celular. |
| `context/ThemeContext.jsx` | Preferencia `system` / `light` / `dark`, guardada en `localStorage.jf_theme`. Con `system` sigue al sistema operativo y reacciona si este cambia. |
| `hooks/useTheme.js` | Acceso al tema. |
| `components/ThemeToggle.jsx` | Botón con ícono (monitor / sol / luna); cada clic pasa a la siguiente opción. Nombre accesible que dice el tema actual y el siguiente. |
| `main.jsx`, `test/utils.jsx` | `ThemeProvider` envuelve la app y las pruebas. |
| Layouts y páginas existentes | Se agregó `dark:` a cada color claro con **una sola tabla de equivalencias** (p. ej. `bg-white` → `dark:bg-slate-900`, `text-slate-900` → `dark:text-slate-100`, `border-slate-200` → `dark:border-slate-800`) para que todo sea coherente. El botón está en el catálogo, el login y el panel. |

**Decisiones**
- Por defecto se respeta el modo del sistema operativo: es lo que espera la mayoría de usuarios.
- Tres estados en un solo botón (no un interruptor de dos) para poder volver a "sistema".

### 2. Componentes y utilidades compartidas (los pide la arquitectura)

| Archivo | Para qué |
|---|---|
| `components/Select.jsx`, `Textarea.jsx` | Mismos estilos y accesibilidad que `Input` (etiqueta, error, ayuda). |
| `components/Modal.jsx` | Diálogo accesible: `role="dialog"`, cierra con Escape o clic fuera, enfoca el primer campo y devuelve el foco al cerrar; en móvil sale desde abajo. |
| `components/Badge.jsx`, `Alert.jsx`, `Pagination.jsx` | Etiquetas de estado, mensajes (error con `role="alert"`) y paginación. |
| `hooks/useFetch.js` | Carga con estado de carga/error, `reload()` y cancelación de la petición anterior. |
| `hooks/useDebounce.js` | Espera 300 ms tras la última tecla (buscador). |
| `utils/format.js` | `formatUSD` y fechas con formato `es-EC`. |
| `utils/apiErrors.js` | Convierte `details` del backend (`body.name`) en errores por campo del formulario. |
| `api/categories.js`, `api/products.js` | Funciones de la API; las páginas nunca llaman a `fetch`. |

### 3. Pantallas

| Archivo | Ruta | Qué hace |
|---|---|---|
| `pages/admin/categories/CategoriesPage.jsx` | `/admin/categorias` (admin) | Tabla con nombre, dirección pública, descripción y nº de productos. Crear y editar en un modal; eliminar con confirmación (muestra el aviso del backend si tiene productos). |
| `pages/admin/products/ProductsPage.jsx` | `/admin/productos` (admin y vendedor) | Buscador (300 ms), filtros por categoría y estado, **guardados en la URL** (`?q=&categoria=&estado=&pagina=`). Columnas: producto (SKU, nº de variantes, etiquetas), categoría, precio, costo, stock (**Agotado** / **bajo** si ≤ mínimo), estado. El **vendedor solo consulta**: no ve crear/editar/eliminar. |
| `pages/admin/products/ProductFormPage.jsx` | `/admin/productos/nuevo` y `/admin/productos/:id` (admin) | Datos generales, etiquetas, activo y variantes. Valida antes de enviar (SKU, precio con 2 decimales, categoría…) y muestra los errores del backend junto a cada campo. Si no hay categorías, enlaza a crearlas. |
| `pages/admin/products/components/VariantEditor.jsx` | — | Filas editables (SKU, color, tamaño, modelo). El stock se muestra pero no se edita; **no deja quitar una variante con stock**. Sin variantes avisa que se creará la "Única". |
| `routes/adminRoutes.js`, `App.jsx` | — | Rutas nuevas (fuera del menú) y páginas cargadas con `React.lazy`. `key` por ruta para que "nuevo" y "editar" no compartan estado. |

### 4. Pruebas — total: 8 archivos, 32 pruebas, todas pasan

| Archivo | Qué verifica |
|---|---|
| `components/ThemeToggle.test.jsx` | Sigue al sistema; ciclo sistema → claro → oscuro → sistema; guarda y respeta la preferencia. |
| `pages/admin/categories/CategoriesPage.test.jsx` | Listado; creación y recarga; validación sin llamar a la API; error 409 al eliminar. |
| `pages/admin/products/ProductsPage.test.jsx` | Precio, costo, estado y avisos de stock; acciones del admin; vendedor solo lectura; la búsqueda hace **una** petición al dejar de escribir; eliminar con confirmación. |
| `pages/admin/products/ProductFormPage.test.jsx` | Validación; creación con variantes **sin enviar stock**; edición que conserva `_id` y bloquea quitar variantes con stock; error de SKU repetido; producto inexistente. |

### 5. Verificación en el navegador

Contra el backend real (puerto 3999, MongoDB temporal): login → crear categoría → crear producto
con 2 variantes → listado con "Agotado" y "Nuevo" → abrir edición. Revisado en **oscuro y claro**,
y en **ancho de celular** (sin desplazamiento horizontal de la página; la tabla se desplaza dentro de
su recuadro). Sin errores en la consola. `npm run build` correcto: las pantallas nuevas van en
archivos aparte (`CategoriesPage`, `ProductsPage`, `ProductFormPage`), así que el catálogo público no
las descarga.

### 6. Pendiente del incremento 2

- `ImportCsvPage` (vista previa y errores por fila).
- Subida de imagen del producto (cuando el backend tenga S3).

---

## Incremento 2 — parte 2: mejoras de interfaz (UI/UX)

- **Fecha:** 13 de noviembre de 2026
- **Rama:** `inc-2/products`
- **Motivo:** revisión de la interfaz con la guía de diseño *UI/UX Pro Max* (lista de verificación:
  sin emojis como íconos, objetivos táctiles de 44 px, foco visible, `prefers-reduced-motion`,
  cursor en lo que se pulsa, contraste, responsive en 375/768/1024 px). Se mantiene la paleta de la
  marca (azul + amarillo lápiz): la guía sugería verde "farmacia", que no corresponde a una papelería.
  Estilo elegido: **diseño plano** (sin degradados pesados, sombras suaves, transiciones de 150 ms).

### 1. Base de estilos (`src/index.css`, `index.html`)

| Qué | Detalle |
|---|---|
| Tipografía | **Rubik** para títulos (`font-heading`) y **Nunito Sans** para el texto (`font-sans`), cargadas desde Google Fonts con `display=swap` y `preconnect`. Si no llegan, se usa la fuente del sistema. Pareja recomendada por la guía para comercio. |
| Tokens | Tonos `brand-200`, `accent-100/300/600`; duraciones y animaciones `fade-in`, `slide-up`, `slide-in-left` definidas en `@theme` (Tailwind v4). |
| Cursor | `cursor: pointer` global en botones (Tailwind v4 ya no lo pone). |
| Foco | `:focus-visible` uniforme (anillo azul, 2 px) para teclado en toda la app; se quitaron los estilos de foco repetidos en cada componente. |
| Movimiento reducido | `@media (prefers-reduced-motion: reduce)` anula animaciones y transiciones. |
| Títulos | `text-wrap: balance` (evita una palabra huérfana en la última línea). |
| Saltar al contenido | Clase `.skip-link`: enlace visible solo al enfocarlo con teclado; lleva a `#contenido` en ambos layouts. |

### 2. Íconos SVG (`components/Icon.jsx`)

Se reemplazaron **todos los emojis** (menú, accesos rápidos, estados vacíos, 404) por una sola
familia de íconos SVG en línea (trazos de Heroicons, MIT) sin agregar dependencias.
`<Icon name="box" />` es decorativo por defecto (`aria-hidden`); con `label` se expone como imagen.
`adminRoutes.js` ahora guarda el **nombre** del ícono (`home`, `receipt`, `chat`, `box`, `upload`,
`folder`, `chart`, `book`, `trending`, `users`).

### 3. Componentes

| Archivo | Cambio |
|---|---|
| `Button.jsx` | Altura mínima 44 px (`md`/`lg`) y 36 px (`sm`, acciones de tabla); prop `icon`; estado `active`; sombra suave en `primary`/`secondary`. |
| `ThemeToggle.jsx` | Área táctil de 44 × 44 px. |
| `Alert.jsx` | Ícono por tono (error, éxito, info): el color ya no es la única señal. |
| `EmptyState.jsx` | Ícono SVG dentro de un recuadro azul claro; entrada con `fade-in`. |
| `Pagination.jsx` | Flechas como íconos; número de página resaltado. |
| `Modal.jsx` | Fondo con desenfoque y `fade-in`; panel con `slide-up`; botón de cierre de 40 px. |

### 4. Layouts y pantallas

| Archivo | Cambio |
|---|---|
| `layouts/PublicLayout.jsx` | `BrandMark` (logo: iniciales sobre azul con esquina amarilla, exportado para reutilizar). Buscador con ícono y 44 px de alto; "Ingresar" con candado; pie con logo y botón de WhatsApp con ícono. |
| `layouts/AdminLayout.jsx` | Menú lateral fijo (`sticky`) con íconos y estado activo resaltado; avatar con iniciales del usuario; "Cerrar sesión" solo con ícono en móvil. Cajón móvil: entra deslizándose, se cierra con **Escape**, al navegar o con el botón ✕; ancho 85 % máx. |
| `pages/auth/LoginPage.jsx` | Franja azul superior (como la cabecera de un cuaderno) con el título encima y la tarjeta cruzándola; botón **mostrar/ocultar contraseña** (`aria-pressed`); errores con `Alert`. |
| `pages/admin/DashboardPage.jsx` | Saludo con el primer nombre; tarjeta de alertas con ícono de campana; accesos rápidos con ícono, descripción y flecha; `hover` con elevación. |
| `pages/catalog/CatalogPage.jsx` | **Portada nueva**: cabecera azul con titular y llamados a la acción ("Ver categorías", "Cotizar por WhatsApp"), tres beneficios y la **lista de categorías** real (`GET /api/categories`, público) con enlaces a `/categoria/:slug`. La cuadrícula de productos sigue siendo del incremento 4. |
| `pages/admin/products/ProductsPage.jsx` | Botón "Nuevo producto" con ícono; acciones "Editar"/"Eliminar" con ícono; filas con `hover`; en móvil se ocultan **Categoría** (< 768 px) y **Costo** (< 1024 px) para que la tabla casi no necesite desplazarse. `aria-busy` al recargar. |
| `pages/admin/categories/CategoriesPage.jsx` | Botones con ícono; estado vacío con acción "Crear la primera categoría"; filas con `hover`. |
| `pages/admin/products/ProductFormPage.jsx` | Sección "Datos generales" con título; texto de ayuda bajo el título; casillas con `accent-brand-700` (antes el color no se aplicaba) y 44 px de alto; enlaces "Volver" con flecha. |
| `VariantEditor.jsx` | Tarjeta blanca; botones con ícono. |
| `routes/ProtectedRoute.jsx`, `NotFoundPage.jsx`, `App.jsx` | Íconos `lock`, `compass`, `tag`. |

### 5. Pruebas

Se ajustaron 3 pruebas porque el "+" de los botones ahora es un ícono: `'+ Nuevo producto'` →
`'Nuevo producto'`, `'+ Nueva categoría'` → `'Nueva categoría'`, `'+ Agregar variante'` →
`'Agregar variante'`. **8 archivos, 32 pruebas, todas pasan.** `npm run build` correcto; el
catálogo sigue sin descargar el código del panel.

### 6. Verificación en el navegador (API simulada en la consola, sin backend)

- Portada pública, login, panel de inicio y listado de productos en **claro y oscuro**.
- Login: mostrar/ocultar contraseña; entrada al panel con rol admin.
- **Móvil (390 px):** sin desplazamiento horizontal de la página (`scrollWidth` = 390); cajón del
  menú con íconos; tabla de productos con columnas ocultas.
- Sin errores en la consola.

### Pendiente

- `ImportCsvPage` y la subida de imagen (parte 3 del incremento 2).
- Las fuentes de Google requieren internet; si el propietario las usa sin conexión se ve la fuente del sistema (aceptable).

---

## Incremento 2 — parte 3: importación CSV e imagen del producto (semanas 3–4)

- **Fecha:** 4 de diciembre de 2026
- **Rama:** `inc-2/products`
- **Entregable del plan:** `ImportCsvPage` y subida de imagen. Con esto el frontend del
  incremento 2 queda completo.
- **Alcance:** solo frontend. Los endpoints los termina en paralelo la sesión del backend; el
  frontend usa este contrato:

| Endpoint | Envía | Recibe |
|---|---|---|
| `POST /api/products/import?dryRun=true` | multipart, campo `file` (.csv) | Vista previa sin guardar: `{ dryRun, delimiter, rows, ignoredColumns, created, valid: [{ line, sku, name, category, price, variants }], errors: [{ line, sku, column, message }] }` |
| `POST /api/products/import` | igual | Misma forma; `created` = productos creados (201 si creó alguno) |
| `POST /api/products/:id/image` | multipart, campo `image` (JPG/PNG/WebP, 5 MB) | `{ product }` con `imageUrl` |
| `DELETE /api/products/:id/image` | — | `{ product }` con `imageUrl: ''` |

### 1. API y utilidades

| Archivo | Qué se agregó |
|---|---|
| `api/products.js` | `importProducts(file, { dryRun })`, `uploadProductImage(id, file)`, `deleteProductImage(id)`. Envían `FormData`; `http.js` no fija `Content-Type` en ese caso (ya era así), así el navegador pone el `boundary`. |
| `utils/download.js` | `downloadText()`: descarga un texto como archivo desde el navegador, con BOM para que Excel respete tildes y "ñ". |
| `components/Icon.jsx` | Ícono `download`. |

### 2. Importar productos (`pages/admin/products/ImportCsvPage.jsx`, ruta `/admin/productos/importar`, solo admin)

Tres pasos con indicador de progreso (**Elegir archivo → Revisar → Resultado**):

1. **Elegir:** zona para arrastrar y soltar o botón "Elegir archivo". Panel lateral con el formato
   (columnas obligatorias y opcionales) y **"Descargar plantilla"**, generada en el navegador con
   separador `;` (el de Excel en español) y ejemplos: producto simple, producto con 2 variantes y
   precios con coma decimal. Antes de enviar se revisa que sea `.csv` y pese ≤ 2 MB.
2. **Revisar:** se envía con `dryRun=true` (no se guarda nada). Muestra filas leídas, productos
   listos y errores; la **tabla de errores** (línea, SKU, columna, problema) para corregir el
   archivo; las columnas que se ignorarán; y la tabla de productos que se crearán. El botón dice
   cuántos se importarán ("Importar 3 productos") y se desactiva si no hay ninguno.
3. **Resultado:** cuántos se crearon, los errores que quedaron y enlaces a "Ver productos" o
   "Importar otro archivo".

**Decisiones**
- Vista previa obligatoria antes de guardar: el plan pide "ver la vista previa y la lista de filas
  con error antes de confirmar".
- Las filas con error **no bloquean** las válidas: se importan las buenas y se informa el resto.
- Se le recuerda al usuario que **el stock no se importa** (empieza en 0 y entra con movimientos
  de inventario, incremento 3) y que los SKU existentes no se modifican.
- `ProductsPage` tiene un botón **"Importar CSV"** junto a "Nuevo producto" (solo admin).

### 3. Imagen del producto

| Archivo | Qué hace |
|---|---|
| `pages/admin/products/components/ImagePicker.jsx` | Sección "Imagen" del formulario: vista previa cuadrada, "Elegir / Cambiar imagen", "Quitar". Revisa en el navegador tipo (JPG, PNG, WebP) y tamaño (≤ 5 MB). La vista previa usa `URL.createObjectURL` y se libera al cambiar. |
| `ProductFormPage.jsx` | La imagen se sube **al guardar**, después de crear/editar el producto (uno nuevo necesita su `_id`). "Quitar" llama a `DELETE …/image`. Si el producto se guardó pero la imagen falló, vuelve al listado con el aviso en rojo explicando qué pasó. |
| `ProductsPage.jsx` | Miniatura de 44 px en cada fila (`loading="lazy"`), con ícono de caja si no tiene imagen. Columna Producto con ancho mínimo para que el nombre no quede apretado. El aviso al volver del formulario acepta tono de error (`noticeTone`). |

### 4. Pruebas — total: 9 archivos, 41 pruebas, todas pasan

| Archivo | Qué verifica |
|---|---|
| `ImportCsvPage.test.jsx` (nuevo, 5) | Vista previa con `dryRun=true` y `FormData`; errores, columnas ignoradas y botón con la cantidad; confirmar sin `dryRun` y resultado; sin válidos no deja importar; error del servidor (columnas faltantes); archivo que no es .csv rechazado sin llamar a la API. |
| `ProductFormPage.test.jsx` (+4) | Al crear sube la imagen **después** del producto; "Quitar" llama a `DELETE …/image`; sin cambios no toca la imagen; un SVG se rechaza en el navegador. |

`npm run build` correcto: `ImportCsvPage` va en su propio archivo (≈4 kB gzip) y solo lo descarga el admin.

### 5. Verificación en el navegador (API simulada, sin backend)

Listado con botón "Importar CSV" y miniaturas → importar: elegir archivo → vista previa con 3
válidos y 2 errores → importar → resultado. Formulario de edición: elegir una imagen PNG muestra la
vista previa y el aviso "se sube al guardar". Sin errores propios en la consola.

### 6. Prueba de punta a punta contra el backend real

Backend real del repositorio con un MongoDB en memoria (sin Atlas ni S3; imágenes en una carpeta
temporal) y el frontend con el proxy de Vite apuntando a él:

- **Importar:** CSV guardado como Excel en Windows (**Windows-1252**, separador `;`, coma
  decimal, una columna desconocida `proveedor` y una fila mala). Vista previa: 5 filas, 3 productos
  listos (el BIC con 2 variantes agrupadas), 2 errores en la línea 6 (categoría inexistente y precio
  no numérico), aviso de la columna ignorada; tildes y "ñ" correctas. Al confirmar: "Se crearon 3
  productos" y aparecen en el listado con stock 0.
- **Imagen:** elegir una PNG en el formulario → guardar → miniatura en el listado servida desde
  `/api/uploads/...` por el proxy. "Quitar" → guardar → la miniatura desaparece y el archivo se
  borra del disco.
- Sin errores en la consola.

Errores de almacenamiento que el backend puede devolver (502 `STORAGE_ERROR` si falla S3, 503
`STORAGE_NOT_CONFIGURED` en producción sin bucket): el frontend muestra su `error.message`; al
guardar un producto el aviso sale en rojo en el listado.

### Pendiente

- En producción las imágenes vendrán de S3/CloudFront; en desarrollo, de `/api/uploads/...` a
  través del proxy de Vite (ya cubierto por la regla de `/api`).


### Regla: ningún archivo `.env` en el repositorio (4 de diciembre de 2026)

Los `.env`, incluida la plantilla `.env.example`, existen solo en local. `.gitignore` ignora `.env`
y `.env.*`; las variables están en la tabla "Variables de entorno" del `README.md`. Crear
`Frontend/.env` es opcional: sin él se usan los valores por defecto.

---

## Integración continua (4 de diciembre de 2026)

`.github/workflows/ci.yml` corre en cada push a `main` y en cada pull request. El trabajo
**Frontend (Vitest + build)** hace `npm ci` (Node 22), `npm test` y `npm run build`, así un PR que
rompe las pruebas o la compilación queda marcado en rojo. No usa secretos ni `.env`.
Detalle en `Backend/docs/BITACORA.md`.

### Corrección: plantilla CSV en Excel (4 de diciembre de 2026)

La plantilla se abría cortada en Excel con separador de coma. Ahora empieza con `sep=;`, usa punto
decimal, no tiene comas ni tildes y se descarga sin BOM (`downloadText(..., { bom: false })`), porque
con BOM Excel ignora `sep=`. La página sugiere guardar como "CSV UTF-8". Detalle en
`Backend/docs/BITACORA.md`.

---

## Incremento 3 — Inventario (semanas 5–6)

- **Fecha:** 11 de diciembre de 2026
- **Rama:** `inc-3/inventory` (la creó la sesión del backend desde `main`; cada sesión toca solo su carpeta)
- **Entregable del plan:** `admin/inventory` (venta rápida, movimientos, kárdex), `useStockLive`,
  alertas en el panel. **Solo frontend**; el backend lo hizo la otra sesión con este contrato:

| Endpoint / evento | Uso en el frontend |
|---|---|
| `POST /api/movements` | entrada/salida `{ type, productId, variantId, quantity, reference? }`; ajuste `{ type: 'ajuste', productId, variantId, countedStock, reference? }`. El **motivo lo pone el backend**. Vendedor: solo `salida`. → `{ movement, product, variant }` |
| `GET /api/movements?page&limit&from&to&type&productId` | Historial (admin), más reciente primero |
| `GET /api/products/:id/kardex?variantId&page&limit` | Kárdex (admin y vendedor), más antiguo primero |
| `GET /api/products/alerts` | Alertas iniciales del panel |
| `stock:updated { productId, variantId, stock, productStock }` | A todos: actualiza el stock en pantalla |
| `stock:low { productId, variantId, sku, name, label, stock, stockMin }` | Solo sala `staff`: nueva alerta |
| Errores | 409 `INSUFFICIENT_STOCK`, 400 `COUNT_UNCHANGED`, 404 `PRODUCT_NOT_FOUND` / `VARIANT_NOT_FOUND`: se muestra `error.message` |

### 1. Tiempo real

| Archivo | Qué hace |
|---|---|
| `api/socket.js` | **Conexión única** de Socket.io (`socket.io-client` 4.8, misma versión que el servidor). Se abre la primera vez que una pantalla la usa, no al cargar la página. `auth` es una función: en cada (re)conexión manda el token **vigente**, así el servidor mete al usuario en la sala `staff`. Reintenta sola si se cae la red. |
| `api/http.js` | Exporta `API_BASE_URL` para que el socket vaya al mismo servidor que la API (sigue siendo el único lugar que conoce la URL y el token) y `onTokenChange()`, que avisa al iniciar o cerrar sesión o cuando un 401 borra el token. El socket se suscribe y se reconecta para entrar o salir de la sala `staff`. Así `AuthContext` no importa Socket.io y **el archivo principal no crece**: `socket.io-client` va en un archivo aparte (≈13 kB gzip) que solo baja el panel; el principal sigue en ≈86 kB gzip. |
| `hooks/useStockLive.js` | `useStockLive({ onUpdate, onLow })` se suscribe a `stock:updated` y `stock:low` y devuelve `{ connected }`. `applyStockUpdate(product, evento)` reemplaza el stock de la variante y el total **sin volver a pedir la lista** (Arquitectura §6). |
| `hooks/useFetch.js` | Nuevo `setData()` para cambiar los datos en pantalla (stock en vivo) sin recargar. |
| `pages/admin/inventory/components/LiveIndicator.jsx` | Etiqueta "Stock en vivo" / "Sin conexión en vivo" (texto + punto, no solo color). |

### 2. Pantallas

| Archivo | Ruta | Qué hace |
|---|---|---|
| `inventory/QuickSalePage.jsx` | `/admin/venta` (admin y vendedor) | Buscar por nombre o SKU → elegir variante (tarjetas con stock; las agotadas desactivadas) → cantidad con − / + (tope = stock) → total → **Registrar venta** (salida). Con un solo producto o un SKU de variante exacto, la variante queda elegida. Lista "Ventas de este turno" con el total. El stock se actualiza en vivo si otra persona vende. |
| `inventory/components/ProductPicker.jsx` | — | Buscador con espera de 300 ms, patrón **combobox** accesible (flechas, Enter, Escape). **Enter elige el primero**: funciona con lector de código de barras (escribe el SKU y manda Enter). |
| `inventory/MovementsPage.jsx` | `/admin/inventario` (admin) | Historial con fecha, producto (enlace al kárdex), tipo y motivo, cantidad con signo (+24 / −3), stock final, usuario y referencia. Filtros por tipo y fechas **en la URL**. Botones **Registrar entrada** y **Ajuste por conteo**. Se recarga sola si llega un movimiento estando en la página 1. |
| `inventory/MovementForm.jsx` | (modal) | Entrada: cantidad que llega + n.º de factura, con vista previa "Stock: 0 → 24". Ajuste: se escribe **lo que se contó** y muestra "Diferencia: −1 · Stock: 3 → 2"; no deja guardar si es igual al stock. |
| `inventory/KardexPage.jsx` | `/admin/kardex/:id` (admin y vendedor) | Stock total (resaltado si está en o bajo el mínimo) y por variante; filtro por variante; tabla cronológica con columnas **Entra / Sale / Saldo**, usuario y referencia. **Abre en la última página** (lo más reciente). El admin puede registrar entrada o ajuste desde aquí con el producto ya elegido. Se recarga si llega un movimiento de ese producto. |
| `admin/components/StockAlerts.jsx` | Panel `/admin` | Alertas iniciales + **en vivo**: `stock:low` agrega la variante con la marca "Nueva"; `stock:updated` actualiza el número o la quita si se repuso sobre el mínimo. Enlace al kárdex. |
| `products/ProductsPage.jsx` | `/admin/productos` | Stock en vivo en la tabla y enlace **Kárdex** en cada fila (también para el vendedor). |
| `utils/movements.js` | — | Etiquetas de tipos y motivos, cantidad con signo. |

### 3. Pruebas — total: 13 archivos, 63 pruebas, todas pasan

Ninguna prueba abre una conexión real: `test/fakeSocket.js` reemplaza `api/socket.js` (en
`test/setup.js`) y las pruebas simulan eventos del servidor con `serverEmit()`.

| Archivo | Qué verifica |
|---|---|
| `QuickSalePage.test.jsx` (4) | Busca solo activos; manda `{ type: 'salida', productId, variantId, quantity }`; SKU exacto preselecciona la variante; tope de cantidad y error 409 del servidor; stock en vivo desactiva una variante agotada. |
| `MovementsPage.test.jsx` (4) | Cantidades con signo y enlaces al kárdex; filtros de la URL a la API; entrada con factura; ajuste con diferencia, `countedStock` y bloqueo de conteo igual al stock. |
| `KardexPage.test.jsx` (4) | Columnas Entra / Sale / Saldo; vendedor sin botones; abre en la última página; recarga solo con eventos de su producto. |
| `http.test.js` (+1) | `onTokenChange` avisa en login, logout y 401. |
| `StockAlerts.test.jsx` (5) | Sin alertas, alertas iniciales, `stock:low` agrega y `stock:updated` quita; `applyStockUpdate`. |

### 4. Prueba de punta a punta contra el backend real

Backend del repositorio con **Socket.io** y MongoDB en memoria (sin Atlas ni S3), dos pestañas
con sesión de administrador:

- **Pestaña 1, Panel:** 2 alertas iniciales (cuaderno agotado, BIC rojo con 3) y "Stock en vivo".
- **Pestaña 2, Venta rápida:** escribir `ESF-BIC-AZ` + Enter (como un lector) elige la variante
  Azul; vender 3 (8 → 5). En la pestaña 1 aparece **sola** "BIC · Azul · Nueva · 5 u.".
- **Inventario:** entrada de 24 cuadernos con factura → aviso "+24, stock 24"; en el panel el
  cuaderno **sale de las alertas** sin recargar.
- **Kárdex del BIC:** ajuste por conteo de Rojo a 2 (diferencia −1) → tabla con Sale 3 / Saldo 5 y
  Sale 1 / Saldo 2; en el panel la alerta de Rojo baja a 2 u.
- **Celular (375 px):** venta rápida usable, sin desplazamiento horizontal. Sin errores en consola.

### Pendiente

- Probar con la cuenta de **vendedor** contra el backend real (las pruebas automáticas ya cubren
  que solo ve venta, productos y kárdex sin botones de entrada/ajuste).
- El catálogo público usará `useStockLive` en el incremento 4.

---

## Incremento 3 — ajuste: venta con stock negativo (pedido del propietario)

- **Fecha:** 11 de diciembre de 2026
- **Rama:** `feat/stock-negativo` (desde `main` después del PR #6)
- **Pedido:** "por el momento no quiero que tenga la validación de que no se puede vender incluso
  si está en menos el stock". El backend agregó `ALLOW_NEGATIVE_STOCK` (por defecto `true`) y
  `GET /api/movements/settings → { allowNegativeStock }`; este cambio es la parte del frontend.

### Qué cambió

| Archivo | Cambio |
|---|---|
| `api/movements.js` | `getInventorySettings()`. |
| `hooks/useInventorySettings.js` (nuevo) | Lee la configuración **una vez** por carga de la app. Mientras carga o si falla, asume `false` (bloquear), que es lo más seguro; el backend decide de todas formas. |
| `utils/movements.js` | `formatStock(n)`: el negativo se muestra con signo menos (−2). |
| `inventory/QuickSalePage.jsx` | Con `allowNegativeStock`: las variantes agotadas o en negativo **se pueden elegir**, la cantidad **no tiene tope**, y si se pide más de lo que hay aparece un aviso ámbar *"Stock insuficiente: faltan 2 u. La venta se registra igual y el stock de Rojo quedará en −2…"*. La confirmación dice "Quedan −2 (faltante: regístralo con una entrada)". Sin la opción, todo queda como antes (bloqueo y error 409 del servidor). |
| `inventory/components/ProductPicker.jsx` | "Agotado" solo con 0; con negativo muestra "−2 u.". |
| `inventory/MovementForm.jsx` | La vista previa "Stock: X → Y" se muestra también con negativos (p. ej. entrada sobre −2: "Stock: −2 → 3"); avisa "(sigue en negativo)". |
| `inventory/KardexPage.jsx`, `MovementsPage.jsx` | Saldos y stock negativos en rojo con signo menos; en el kárdex, "Faltante: registra una entrada o un ajuste". |
| `components/StockAlerts.jsx` | Negativo → "Faltan 2 u." (el backend ya incluye estas variantes en las alertas). |
| `products/ProductsPage.jsx` | `StockBadge`: "−2 · faltante" en rojo. |

### Pruebas — 13 archivos, 68 pruebas, todas pasan

- `QuickSalePage.test.jsx` (+3): con la opción activa deja vender 4 con 2 en stock, muestra
  "quedará en −2" y manda la venta; variantes en 0 o negativas se pueden elegir; con la opción
  desactivada la agotada sigue bloqueada y se elige sola la única con stock.
- `StockAlerts.test.jsx` (+1): una variante en −2 se muestra "Faltan 2 u.".
- `ProductFormPage.test.jsx` (+1): una variante en negativo no se puede quitar.
- `test/setup.js`: limpia la configuración guardada entre pruebas.

### Verificación contra el backend real (valor por defecto `ALLOW_NEGATIVE_STOCK=true`)

Como **vendedor**: venta rápida de 5 esferos rojos con 3 en stock → aviso "faltan 2 u.", venta
registrada, "Quedan −2". En el panel la alerta dice "Faltan 2 u."; en Productos el total del BIC
baja a 6 (8 azul − 2 rojo).

### A tener en cuenta

- **Quitar variantes con faltante:** el backend no deja quitar una variante con stock **distinto de
  0** (409 `VARIANT_HAS_STOCK`), ni eliminar un producto con alguna variante ≠ 0, así que el
  faltante no se pierde. En `VariantEditor` el botón **Quitar** ahora se desactiva con
  `stock !== 0` (antes `> 0`) y su ayuda dice "Tiene stock distinto de 0: registra un ajuste a 0
  antes de quitarla", para que no aparezca habilitado y luego falle.

---

## Incremento 3 — mejoras de diseño: vista de stock y más vendidos

- **Fecha:** 11 de diciembre de 2026
- **Rama:** `feat/inventario-stock-vista` (desde `main`)
- **Origen:** referencias de la industria (shadcn/ui, Odoo, Cleverence, Shopify, Microsoft
  Dynamics 365, Fresha) dibujadas primero en el lienzo *Plantillas de inventario Jean-Fabri* y
  aprobadas antes de programarlas. La justificación de cada decisión está en el documento
  *Justificación del diseño del inventario · Jean-Fabri*.

### Qué se agregó

| Archivo | Qué hace |
|---|---|
| `hooks/useStockAlerts.js` (nuevo) | Lista en vivo de variantes en o bajo su mínimo (`/api/products/alerts` + `stock:low` + `stock:updated`) y `alertStatus()` (bajo / agotado / faltante). Antes vivía dentro de `StockAlerts.jsx`; ahora la comparten el panel y Productos. |
| `components/StockLevel.jsx` (nuevo) | Número de stock + **barra de nivel** frente al mínimo (llena al doble del mínimo; verde, ámbar o rojo) + `stockStatus()`. Texto accesible con el estado ("2 unidades, stock bajo, mínimo 5"): el color nunca es la única señal. |
| `products/components/StockFilterCards.jsx` (nuevo) | Tarjetas **Productos / Stock bajo / Agotados / Faltantes** con su número; son botones con `aria-pressed`. |
| `products/ProductsPage.jsx` | Tarjetas arriba de los filtros. Tocar una pone `?stock=bajo|agotado|faltante` en la URL y la tabla muestra **solo esas variantes** (con nivel y enlace al kárdex), filtrables con el buscador; categoría y estado se ocultan porque no aplican. La columna Stock de la tabla normal ahora muestra la barra de nivel y el estado en palabras. |
| `hooks/useFrequentProducts.js` (nuevo) | **Más vendidos en este equipo**: guarda en `localStorage` (`jf_mas_vendidos`) id, nombre, SKU, precio y unidades vendidas; máximo 30, ordenados por unidades. |
| `inventory/QuickSalePage.jsx` | Debajo del buscador, hasta **6 botones de más vendidos**; un toque trae el producto actualizado (`GET /api/products/:id`) y lo deja listo para vender. Cada venta suma al ranking. Sin ventas, explica para qué sirve. |
| `admin/components/StockAlerts.jsx` | Usa `useStockAlerts` (mismo comportamiento). |

### Decisiones y límites

- Las tarjetas de Stock bajo, Agotados y Faltantes cuentan **variantes con stock mínimo definido**,
  porque es lo que el backend ya entrega en vivo. Una variante en 0 sin mínimo no se cuenta.
- Los más vendidos son **por computadora** y se pierden al borrar los datos del navegador. El
  ranking compartido de la tienda llegará con el reporte de más vendidos (incremento 6) o con un
  endpoint propio si el propietario lo pide antes.
- En el lienzo los botones de más vendidos muestran el stock; en el código muestran precio y
  unidades vendidas, porque el stock guardado podría estar viejo. Al abrir el producto se ve el stock real.
- El botón "Escanear código" con la cámara del celular no se implementó: el lector de mostrador ya
  funciona con el buscador.

### Pruebas — 13 archivos, 73 pruebas, todas pasan

- `ProductsPage.test.jsx` (+3): conteo de las tarjetas; al tocar Faltantes solo se ven esas
  variantes con su barra ("−2 unidades, faltante, mínimo 5") y enlace al kárdex; tarjeta sin
  variantes → "Ninguna variante está agotada.". Se actualizó la prueba de la columna Stock.
- `QuickSalePage.test.jsx` (+2): sin ventas muestra la explicación; después de vender, el producto
  aparece en más vendidos, se guarda en `localStorage` y se abre de un toque; la lista guardada se
  ordena por unidades.

### Verificación contra el backend real

Como vendedor: venta de 3 esferos azules → aparece "Esferográfico BIC · 3 vendidos" y al tocarlo se
abre listo para vender. En Productos: tarjetas 2 productos, 2 stock bajo, 1 agotado, 0 faltantes;
"Stock bajo" muestra Azul (5) y Rojo (3) con barras ámbar y queda `?stock=bajo` en la URL. En
celular (375 px) las tarjetas pasan a dos columnas y la tabla se desplaza dentro de su recuadro.

---

## Incremento 4 — Catálogo público (semanas 7–8)

- **Fecha:** 23 de diciembre de 2026
- **Rama:** `inc-4/catalog` (la creó la sesión del backend desde `main`; cada sesión toca solo su carpeta)
- **Entregable del plan:** `pages/catalog`, `PublicLayout`, filtros y búsqueda, stock en vivo.
  Solo frontend; el backend lo hizo la otra sesión con este contrato:

| Endpoint / evento | Uso en el frontend |
|---|---|
| `GET /api/catalog?q&category&minPrice&maxPrice&tag&available&sort&page&limit` | Cuadrícula. `sort`: relevancia · precio-asc · precio-desc · nombre · recientes. Devuelve `{ items, page, limit, total, pages, category }`; cada item: `_id, slug, sku, name, price, imageUrl, category, tags (nuevo/oferta), stock, available, lastUnits, variantsCount`. Nunca trae costo ni stock mínimo. |
| `GET /api/catalog/:slug` | Detalle con `description` y `variants: [{ _id, sku, label, stock, available, lastUnits }]`. 404 si no existe o está inactivo. |
| `stock:updated { productId, variantId, stock, productStock, lastUnits, productLastUnits }` | Visitantes: valores ya recortados a 0. El cliente igual recorta (un admin con sesión recibe los reales). |

### Qué se agregó

| Archivo | Qué hace |
|---|---|
| `api/catalog.js` | `listCatalog(params)`, `getCatalogProduct(slug)`. |
| `utils/whatsapp.js` | `whatsappLink(text, número)` (wa.me con el texto codificado; sin número sirve para compartir), `productInquiryText` (producto, variante, SKU, precio y enlace) y `productShareText`. El número sale de `VITE_WHATSAPP_NUMBER`. |
| `pages/catalog/CatalogPage.jsx` | `/` y `/categoria/:slug`. Portada (solo sin búsqueda ni filtros), título según contexto ("Resultados para “x”", nombre y descripción de la categoría), total, orden, **chips de filtros activos** con "Quitar todo", filtros en barra lateral (escritorio) o desplegable (celular), **esqueleto** mientras carga, vacío con "Preguntar por WhatsApp", 404 de categoría, paginación de 24. **Filtros en la URL** (`?q=&min=&max=&etiqueta=&disponibles=1&orden=&pagina=`), así el enlace se comparte. |
| `pages/catalog/ProductDetailPage.jsx` | `/producto/:slug`. Ruta de migas, imagen, etiquetas, precio, disponibilidad (`role="status"`), **selector de variante** (elige la primera con stock), **"Consultar por WhatsApp"** con el mensaje ya escrito, **Compartir** (menú del sistema o WhatsApp), aviso si está agotado, descripción y 404. |
| `components/ProductCard.jsx`, `ProductGrid.jsx` | Tarjeta con imagen `loading="lazy"`, etiquetas **Nuevo / Oferta / Últimas unidades**, categoría, precio, disponibilidad con ícono y texto, "N opciones". Toda la tarjeta lleva al detalle (un solo enlace accesible). Cuadrícula **2 columnas en celular, 3 en tablet, 4 en escritorio**. |
| `components/Filters.jsx` | Categoría (botones con `aria-pressed`), precio mín./máx. (se aplica al salir del campo o con Enter; si se invierten, se ordenan), etiquetas Nuevo/Oferta, "Solo con stock disponible". |
| `components/SearchBar.jsx` | Buscador del encabezado: espera **300 ms** y deja `?q=` en la URL; desde el detalle lleva al catálogo; sigue a la URL si cambia por atrás o "Quitar todo". |
| `components/availability.js` | `availability()` (disponible / últimas unidades / agotado) y `applyCatalogStock()` para el stock en vivo (recorta negativos a 0). |
| `layouts/PublicLayout.jsx` | Usa `SearchBar`. |
| `hooks/useStockLive.js` | **Carga `socket.io-client` aparte** (`import()`), después de pintar: el catálogo no espera al tiempo real. Archivo principal: ≈92 kB gzip; socket: 13 kB aparte. |

### Decisiones

- La portada se muestra solo sin búsqueda ni filtros; al buscar, los resultados suben arriba.
- En el catálogo público no se muestra el número de productos de cada categoría: `productCount` cuenta también los inactivos.
- La variante inicial se fija al cargar: si se agota en vivo, la selección no salta sola a otra (la prueba lo encontró).
- Sin `VITE_WHATSAPP_NUMBER`, el detalle invita a consultar en el local en vez de un botón que no lleva a nadie.

### Pruebas — 15 archivos, 88 pruebas, todas pasan

- `CatalogPage.test.jsx` (7): portada y tarjetas con las 4 etiquetas/estados; búsqueda con espera que queda en la URL y hace **una** petición; filtros de la URL a la API y chip que los quita; categoría desde los filtros cambia la ruta; sin resultados; categoría 404; stock en vivo que agota una tarjeta sin recargar.
- `ProductDetailPage.test.jsx` (8): ruta, precio, etiquetas y variante inicial; variante agotada; sin número de WhatsApp; stock en vivo sin saltar de variante; 404; mensaje y enlace de WhatsApp; `applyCatalogStock` con negativos y `productLastUnits`.

### Verificación contra el backend real

MongoDB en memoria con 5 productos (uno inactivo): la portada muestra **4** con Nuevo, Oferta, Últimas unidades y Agotado; buscar `lapiz` (sin tilde) encuentra "Lápiz HB"; `/categoria/utiles-escolares?etiqueta=oferta` abre con la descripción y el chip "Oferta"; el detalle arma el mensaje de WhatsApp con variante, SKU, precio y enlace. **En vivo:** con el detalle en "Rojo · Últimas unidades", un vendedor vendió los 3 desde otra pestaña y el detalle cambió solo a "Agotado · Rojo". Celular (375 px): 2 columnas, sin desplazamiento horizontal.

### Pendiente

- "Mi lista de útiles / favoritos" (alcance del plan) no estaba en este incremento.
- Las imágenes reales de los productos se cargan desde el panel (incremento 2); en la prueba los productos no tenían foto.

---

## Incremento 5 — Cotizaciones (semana 9)

- **Fecha:** 23 de diciembre de 2026
- **Rama:** `inc-5/quotations` (desde `main`; cada sesión toca solo su carpeta)
- **Entregable del plan:** `admin/quotations` (QuotationsPage, QuotationEditor, StatusControl), `utils/whatsapp.js`.
  Solo frontend; el backend lo hizo la otra sesión con este contrato:

| Endpoint | Uso |
|---|---|
| `GET /api/quotations?page&limit&status&q&from&to` | Listado, más reciente primero; `q` busca por código, cliente o teléfono. |
| `GET /api/quotations/:id` | Detalle con `history`, `nextStatuses` y, por ítem, `subtotal` y `stock` actual (puede ser negativo; `null` si la variante ya no existe). |
| `POST /api/quotations { customer, items: [{ productId, variantId, quantity }] }` | Crear. **No se manda precio**: el servidor copia nombre y precio actuales; variantes repetidas se suman. |
| `PATCH /api/quotations/:id { customer?, items? }` | Editar (lista completa). Lo que ya estaba conserva su **precio acordado**; lo nuevo toma el actual. 409 `QUOTATION_LOCKED` si está vendida o cancelada. |
| `PATCH /api/quotations/:id/status { status }` | Recibida → Confirmada → Vendida, o Cancelada. **Vendida** genera las salidas de inventario (todas o ninguna; motivo `cotizacion`, referencia = código). |
| Errores | 409 `INVALID_TRANSITION` · `QUOTATION_CHANGED` (otra persona la cambió: recargar) · `ITEM_UNAVAILABLE` · `INSUFFICIENT_STOCK` (solo con `ALLOW_NEGATIVE_STOCK=false`) · 400 `PRODUCT_INACTIVE` · 404. |

### Qué se agregó

| Archivo | Qué hace |
|---|---|
| `api/quotations.js` | `listQuotations`, `getQuotation`, `createQuotation`, `updateQuotation`, `changeQuotationStatus`. |
| `utils/quotations.js` | Estados y colores, `quotationTotal` (en centavos), `toWhatsAppNumber` (`0991234567` → `593991234567`; un fijo no recibe WhatsApp), `itemName` y `quotationMessage` (saludo, código, cada ítem con cantidad, precio y subtotal, total). |
| `quotations/QuotationsPage.jsx` | `/admin/cotizaciones`: filtro por estado (botones con `aria-pressed`) y búsqueda con espera de 300 ms, **en la URL**; tabla con código, cliente y teléfono, unidades, total, estado y fecha; "Nueva cotización". |
| `quotations/QuotationEditor.jsx` | `/admin/cotizaciones/nueva` y `/:id`. Cliente (nombre y celular, 7–15 dígitos como el backend). Productos con el **mismo buscador de la venta rápida** (nombre, SKU o lector de código), variante, cantidad con − / +, subtotal y **total en vivo**; la misma variante agregada dos veces se suma. Aviso "Stock actual 8: faltan 4 u." (se puede cotizar igual). Panel lateral: **Enviar por WhatsApp** al celular del cliente con el detalle, **estado** e **historial**. Con cambios sin guardar no deja enviar ni cambiar el estado. Vendida o cancelada: solo lectura. `QUOTATION_CHANGED` recarga y avisa. |
| `quotations/StatusControl.jsx` | Línea de pasos (Recibida → Confirmada → Vendida / Cancelada) y botones según `nextStatuses`. **Vender** y **cancelar** piden confirmación; el modal de venta lista lo que se descontará y avisa, según `GET /api/movements/settings`, si quedará en negativo o si el servidor la rechazará. |
| `routes/adminRoutes.js`, `App.jsx` | Rutas `cotizaciones/nueva` y `cotizaciones/:id` (admin y vendedor), cargadas aparte (≈7,6 kB gzip). |
| `inventory/components/ProductPicker.jsx` | **Corrección:** después de elegir un producto, volver a escribir rápido el mismo término no mostraba resultados (también afectaba a la venta rápida). Ahora solo se vacía el cuadro y los resultados se conservan. |

### Decisiones

- El enlace de WhatsApp lo arma el frontend con lo **guardado**, no con lo que se está editando.
- Un teléfono fijo se puede guardar (el backend acepta 7–15 dígitos), pero el panel avisa que no se le puede enviar por WhatsApp.
- El total que manda es el del servidor; el de la pantalla es una vista previa calculada en centavos.

### Pruebas — 16 archivos, 99 pruebas, todas pasan

`Quotations.test.jsx` (11): teléfonos a wa.me y mensaje con detalle y total; listado con filtro de estado en la URL; validación sin llamar a la API; crear sumando la misma variante y **sin precios** en el cuerpo; aviso de faltante; enlace de WhatsApp, historial y botones según `nextStatuses`; con cambios sin guardar no se envía ni cambia el estado; confirmar → vender con aviso de negativo; vendida en solo lectura; `QUOTATION_CHANGED` recarga.

### Verificación contra el backend real

Como vendedor: nueva cotización para "María López" con 12 esferos azules (stock 8, aviso "faltan 4 u.") y 1 cuaderno → **COT-000001**, total $5,10; el enlace de WhatsApp va a `wa.me/593991234567` con el detalle. Confirmar → Vender: el modal avisa que quedará en negativo; tras confirmar, la cotización queda Vendida y de solo lectura. En Productos → Faltantes aparece "Esferográfico BIC · Azul −4", y en el kárdex: **Salida · Cotización · 12 · saldo −4 · COT-000001**.

---

## Incremento 6 — Reportes y optimización de carga (semana 10)

- **Fecha:** 23 de diciembre de 2026
- **Rama:** `inc-6/reports` (desde `main`; cada sesión toca solo su carpeta)
- **Entregable del plan:** `admin/reports` (ReportsPage) y optimización de carga.
  Solo frontend; el backend lo hizo la otra sesión. Contrato definitivo (solo administrador; fechas
  `AAAA-MM-DD` en hora de Ecuador; sin fechas = últimos 30 días; filtro `categoryId` opcional):

| Endpoint | Qué devuelve |
|---|---|
| `GET /api/reports/mas-vendidos?from&to&categoryId&limit` | Una fila por producto: `units`, `sales`, `quotationUnits`, `stock` (puede ser negativo), `perDay`, `coverageDays`, `rotation` (`null` = sin datos) y desglose `variants`. `summary { units, sales, products }`. |
| `GET /api/reports/stock-minimo?categoryId` | Variantes en o bajo su `stockMin`, con `missing`; `summary { variants, outOfStock }`. Estado actual, sin período. |
| `GET /api/reports/sin-movimiento?days&categoryId` | Productos con stock **sin ventas** desde `since`; `value` = stock × costo, `lastSaleAt` (`null` = nunca vendido), `daysWithoutSale`. `summary { products, units, value }`. |
| `GET /api/reports/conversion?from&to` | Cotizaciones creadas en el período: `byStatus`, `conversionRate` y `closedRate` en % (`null` sin datos), `quotedAmount`, `soldAmount`, `averageHoursToSale`. |

**Montos de venta:** al principio no se mostraban, porque el movimiento no guardaba el precio y calcularlo
con el de hoy daría cifras falsas. El propietario aprobó guardar el precio en cada venta; ver la sección
"Precio de cada venta" más abajo. El plan también menciona un gráfico de ventas por día y por categoría ("Could"); el backend no tiene ese
endpoint y queda para cuando el propietario lo pida.

### Qué se agregó

| Archivo | Qué hace |
|---|---|
| `api/reports.js` | `getReport(tipo, filtros)` con el contrato documentado. |
| `utils/reports.js` | Período (`todayEC` en hora de Ecuador, presets 7/30/90 días o rango), formatos (`formatPercent` con `null` → "—", `formatHours`, `formatDate`), `coverageInfo` (Sin stock · menos de 7 días en rojo · menos de 15 en ámbar) y `toCsv` para Excel en español (`;` y coma decimal). |
| `reports/ReportsPage.jsx` | `/admin/reportes`: pestañas accesibles (`role="tab"`) para **Más vendidos**, **Stock mínimo**, **Sin movimiento** y **Cotizaciones**. Cada reporte muestra solo sus filtros (período, categoría o días), y **todos quedan en la URL** (`?reporte=&periodo=&desde=&hasta=&categoria=&dias=`). Los datos se guardan junto con su tipo, así al cambiar de pestaña nunca se pintan datos de otro reporte. |
| `reports/TopSellersReport.jsx` | Cifras (unidades, ventas, productos, cuántos se agotan en menos de 7 días), gráfico de barras del top 10 y tabla con desglose por variante, por día, stock, **cobertura** y **rotación**. Enlace al kárdex. |
| `reports/LowStockReport.jsx` | Lista de compras: barra de nivel (`StockLevel`), cuánto falta para el mínimo y el total a reponer. |
| `reports/NoSalesReport.jsx` | Productos sin ventas en 30/60/90/180/365 días, ordenados por **capital inmovilizado** (stock × costo), con "Nunca vendido". |
| `reports/ConversionReport.jsx` | Tasa de conversión y de cierre, monto vendido frente al cotizado, tiempo promedio hasta la venta y barras por estado; enlace a las cotizaciones confirmadas pendientes. |
| `reports/components/ReportParts.jsx` | `KpiTile`, `BarList` (barras horizontales de un solo color, valor escrito en cada fila y detalle al pasar el mouse o enfocar con el teclado), `ReportTable` y `CsvButton`. |

**Gráficos sin librería:** las barras son HTML y CSS (≈1 kB). Una librería de gráficos sumaría entre 40 y 100 kB
gzip a una pantalla que solo usa barras. Tienen una sola serie y un solo color; el nombre va escrito, así que el
color nunca es la única señal. Cada barra se puede enfocar con el teclado y lee su valor (`aria-label`). La tabla de
cada reporte cumple la función de "vista de tabla" del gráfico.

### Optimización de carga

| Cambio | Archivo | Efecto |
|---|---|---|
| React y el router en su propio archivo (`codeSplitting.groups` de Vite 8 / Rolldown) | `vite.config.js` | El código de la app bajó de **92,9 kB** a **14,8 kB** gzip. React (81,4 kB) casi no cambia entre despliegues, así que el navegador y CloudFront lo conservan en caché y solo se descarga de nuevo lo que cambió. |
| Precarga por intención: al pasar el mouse, enfocar o tocar un enlace del menú o un acceso rápido, se descarga esa pantalla. No se precarga nada si el celular tiene activado el **ahorro de datos**. | `routes/adminPages.js` (nuevo), `AdminLayout.jsx`, `DashboardPage.jsx` | Al hacer clic la pantalla ya está descargada. `App.jsx` toma las pantallas de la misma tabla. |
| `Suspense` alrededor del contenido del panel | `AdminLayout.jsx` | Mientras baja una sección, el menú y la cabecera siguen visibles, en lugar de un spinner de pantalla completa. |
| Imagen principal del detalle con `fetchPriority="high"` y miniaturas del buscador con `loading="lazy"` | `ProductDetailPage.jsx`, `ProductPicker.jsx` | La imagen que más importa llega primero y las miniaturas fuera de pantalla no compiten con ella. |

### Pruebas — 17 archivos, 110 pruebas, todas pasan

`Reports.test.jsx` (11):
- **Utilidades:**
  - el período (preset, rango y rango al revés);
  - "hoy" según la hora de Ecuador;
  - la cobertura, las horas y el CSV con `;` y coma decimal.
- **Más vendidos:** el período por defecto va a la API; también se prueban el gráfico, el stock negativo, "Sin stock", el desglose por variante y la rotación `null`.
- **Filtros:**
  - el período y la categoría quedan en la URL y llegan a la API;
  - un rango personalizado usa las fechas elegidas.
- **Stock mínimo:** se muestra sin período y enlaza al kárdex de la variante.
- **Sin movimiento:** los días quedan en la URL y aparecen "Nunca vendido" y el valor al costo.
- **Cotizaciones:** las tasas en %, y "—" cuando el dato es `null`.
- **Errores:** el error del servidor se muestra con opción de reintentar.

### Verificación contra el backend real

Como administrador, con datos sembrados (ventas de mostrador, cuatro cotizaciones y productos creados hace 120 días):
- **Más vendidos (30 días):**
  - 35 unidades en 8 ventas;
  - Lápiz HB 15;
  - Esferográfico BIC 14 (Azul 12 · Rojo 2, stock −3, "Sin stock");
  - Cuaderno 6.
  - La venta del compás de hace 45 días queda fuera del período.
- **Stock mínimo:** esfero azul −4 (+9) y rojo 1 (+4); 13 unidades para llegar al mínimo.
- **Sin movimiento:**
  - a 30 días: Mochila ($44,00, nunca vendida, 120 días) y Compás ($7,20, última venta el 8 nov.); capital inmovilizado $51,20;
  - a 60 días: solo la mochila.
- **Cotizaciones:** conversión 25 % (1 vendida de 4), cierre 50 %, $5,10 vendidos de $33,10 cotizados.
- **Precarga:** al pasar el mouse sobre "Reportes" en el menú, el navegador pidió `ReportsPage` antes del clic.
- **Celular (375 px):** las cifras pasan a dos columnas y las barras se ajustan.
  Ahí se corrigió que el gráfico era muy angosto y que la tabla pedía desplazarse más de lo necesario.

---

## Incremento 6 — ajuste: precio de cada venta (pedido del propietario)

- **Fecha:** 23 de diciembre de 2026
- **Rama:** `feat/precio-venta` (creada por la sesión del backend sobre `inc-6/reports`)
- **Motivo:** el propietario aprobó que cada venta guarde su precio para ver ingresos reales. El backend copia
  el precio al vender: en el mostrador, el precio del producto; en una cotización, el precio acordado.
  `POST /api/movements` no acepta `price`, porque lo pone el servidor.

| Campo nuevo | Dónde |
|---|---|
| `price` (unitario; `null` en entradas, ajustes y ventas antiguas) | Cada movimiento de `GET /api/movements` y `GET /api/products/:id/kardex` |
| `revenue` (número, o `null` si ninguna venta tiene precio) y `unitsWithoutPrice` | Cada fila y el `summary` de `GET /api/reports/mas-vendidos` |

### Qué cambió

| Archivo | Qué hace |
|---|---|
| `utils/movements.js` | `saleAmount(movimiento)`: precio unitario y total de la venta, calculado en centavos. Devuelve `null` si no es venta o no tiene precio. |
| `inventory/components/SalePrice.jsx` (nuevo) | Celda "Venta": total en negrita y "$0,30 c/u" debajo. Queda vacía en entradas y ajustes, y dice "Sin precio" en una venta antigua. |
| `inventory/KardexPage.jsx`, `inventory/MovementsPage.jsx` | Nueva columna **Venta**. |
| `reports/TopSellersReport.jsx` | La cifra **Ingresos** reemplaza a "Productos vendidos" (ese número pasa a la ayuda de "Unidades vendidas"). La tabla suma una columna **Ingreso**, y el detalle del gráfico y el CSV también lo incluyen. |

**Ventas sin precio:** las ventas anteriores al cambio no se estiman con el precio de hoy.
- **Ingreso parcial:** si hay alguna, un aviso dice cuántas unidades quedaron fuera, la cifra se pinta en ámbar ("parcial") y cada fila afectada muestra "parcial · N u. sin precio".
- **Sin ningún precio:** el ingreso aparece como "—" y no como $0,00.

### Pruebas — 17 archivos, 113 pruebas, todas pasan

- `Reports.test.jsx` (+2):
  - **ingresos parciales:** el aviso con las unidades sin precio y "Sin precio" en la fila;
  - **sin ningún precio:** "—" en lugar de $0;
  - además, la prueba principal verifica los ingresos ($8,10 y $3,60).
- `MovementsPage.test.jsx` (+1): importe y precio unitario de una venta, celda vacía en ajustes y entradas, y "Sin precio" en una venta antigua.
- `KardexPage.test.jsx`: la columna Venta muestra "$1,80 · $0,30 c/u" (6 × $0,30).

### Verificación contra el backend real

Se usaron las mismas ventas y cotizaciones de la verificación anterior, y a una venta de 5 lápices se le quitó el precio para simular una venta antigua.
- **Más vendidos:**
  - **Ingresos $15,70 (parcial):** lápiz $2,50, esferos $4,20 y cuadernos $9,00, con el aviso de 5 unidades sin precio.
  - **Lápiz HB:** su fila muestra "parcial · 5 u. sin precio".
- **Inventario:**
  - la venta por cotización COT-000001 muestra $3,60 (12 × $0,30, el precio acordado);
  - las ventas de mostrador muestran su importe;
  - la venta antigua del lápiz dice "Sin precio".

