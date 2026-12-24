# Backend — Papelería Jean-Fabri

API REST en **Node.js + Express 5** con **Socket.io**, sobre **MongoDB Atlas** (Mongoose).
Atiende al catálogo público y al panel de administración. Es la única pieza que escribe en la base
de datos y en el bucket de imágenes.

> Arquitectura completa: `Documentacion/Arquitectura_Backend_Jean-Fabri.pdf`.
> Registro de lo que se agrega en cada incremento: [`docs/BITACORA.md`](docs/BITACORA.md).
> Despliegue en EC2: [`docs/DESPLIEGUE_EC2.md`](docs/DESPLIEGUE_EC2.md).

## Requisitos

- Node.js 22 o superior
- Una base en MongoDB Atlas (o un MongoDB local) para desarrollo
- Las pruebas **no** necesitan Atlas: usan `mongodb-memory-server` (la primera ejecución descarga
  el binario de MongoDB, ~100 MB, y tarda unos minutos).

## Puesta en marcha

1. Instala las dependencias:
   ```bash
   npm install
   ```
2. Crea el archivo `Backend/.env` con las variables de la tabla de abajo (como mínimo
   `MONGODB_URI` y `JWT_SECRET`). **El `.env` vive solo en tu computadora:** git lo ignora y no
   hay plantilla en el repositorio.
3. Crea el primer administrador:
   ```bash
   ADMIN_PASSWORD='<tu-contraseña>' npm run seed:admin -- --name "Jean Pierre Mora" --email admin@jeanfabri.com
   ```
4. Arranca en http://localhost:3000 (se reinicia al guardar):
   ```bash
   npm run dev
   ```

El frontend (`Frontend/`, `npm run dev`) reenvía `/api` y `/socket.io` a `http://localhost:3000`,
así que no hace falta configurar CORS en desarrollo.

## Variables de entorno (`Backend/.env`)

| Variable | Obligatoria | Por defecto | Uso |
|---|---|---|---|
| `MONGODB_URI` | Sí | — | Conexión a MongoDB (Atlas → Connect → Drivers). En local sin credenciales: `mongodb://127.0.0.1:27017/jeanfabri`. |
| `JWT_SECRET` | Sí | — | Firma de los JWT, mínimo 32 caracteres. Genera uno con `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`. |
| `NODE_ENV` | No | `development` | `production` en EC2. |
| `PORT` | No | `3000` | Puerto de la API. |
| `JWT_EXPIRES_IN` | No | `8h` | Duración de la sesión. |
| `BCRYPT_ROUNDS` | No | `10` | Costo del hash de contraseñas. |
| `CORS_ORIGIN` | No | vacío | Orígenes permitidos separados por coma. Vacío en producción (CloudFront comparte dominio). |
| `TRUST_PROXY` | No | `1` | Proxies delante de la API (CloudFront → EC2 = 1). |
| `LOGIN_RATE_LIMIT` | No | `10` | Intentos fallidos de login por IP cada 15 min. |
| `AWS_REGION` | No | `us-east-1` | Región de S3. |
| `S3_BUCKET_IMAGES` | En producción | vacío | Bucket de imágenes. Vacío en desarrollo = carpeta local. |
| `IMAGES_BASE_URL` | No | URL del bucket | Dominio de CloudFront para las imágenes. |
| `UPLOADS_DIR` | No | `uploads` | Solo desarrollo: carpeta de imágenes sin S3. |
| `ALLOW_NEGATIVE_STOCK` | No | `true` | `true`: se puede vender aunque no haya stock y el stock queda negativo. `false`: la venta se rechaza con 409 si no alcanza (regla original de la arquitectura). |

Nunca pongas valores reales en archivos del repositorio, ni siquiera de ejemplo. En EC2 las
credenciales de AWS vienen del rol de IAM, no del `.env`.

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` | Arranca con `node --watch` (recarga al guardar). |
| `npm start` | Arranca en modo normal (lo usa PM2). |
| `npm test` | Pruebas Jest + Supertest sobre MongoDB en memoria. |
| `npm run seed:admin` | Crea el primer administrador (ver arriba). |

## Estructura

```
Backend/
├── src/
│   ├── app.js                 Express: middlewares globales y montaje de rutas (createApp)
│   ├── server.js              Servidor HTTP + Socket.io, arranque y apagado ordenado
│   ├── models.js              Registra los 5 modelos
│   ├── config/                env.js (variables validadas), db.js (Mongoose), s3.js
│   ├── middlewares/           auth, requireRole, validate, upload, errorHandler
│   ├── modules/<módulo>/      *.routes · *.controller · *.service · *.model · *.schema
│   ├── sockets/stock.js       stock:updated y stock:low (sala staff)
│   └── utils/                 AppError, logger, pagination, jwt, roles, slugify, uuid
├── tests/                     Jest + Supertest, una carpeta por módulo
├── scripts/create-admin.js    Alta del primer administrador
└── ecosystem.config.js        PM2
```

(`.env` y `uploads/` existen solo en local; git los ignora.)

Flujo de una petición: **ruta → auth → requireRole → validate → controlador → servicio → modelo → MongoDB**.
Cualquier error termina en `errorHandler`.

## Contrato de la API

Respuesta de error (siempre la misma forma):

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Revisa los datos enviados.", "details": [{ "field": "body.email", "message": "Correo electrónico inválido" }] } }
```

Listados paginados: `{ items, page, limit, total, pages }` (`?page=1&limit=20`, máx. 100).

### Endpoints disponibles (incrementos 1 y 2)

| Método y ruta | Acceso | Respuesta |
|---|---|---|
| `GET /api/health` | Público | `{ status, db, uptime }` (503 si la base no está conectada) |
| `POST /api/auth/login` | Público, máx. 10 intentos fallidos / 15 min por IP | `{ token, user }` |
| `GET /api/auth/me` | Autenticado | `{ user }` |
| `GET /api/users` | Admin | Listado paginado (`q`, `role`, `active`) |
| `GET /api/users/:id` | Admin | `{ user }` |
| `POST /api/users` | Admin | `201 { user }` — `{ name, email, password, role }` |
| `PATCH /api/users/:id` | Admin | `{ user }` — `{ name?, email?, password?, role?, active? }` |
| `GET /api/categories` | Público | `{ items }` con `productCount` |
| `POST /api/categories` | Admin | `201 { category }` — `{ name, description?, slug? }` |
| `PATCH /api/categories/:id` | Admin | `{ category }` |
| `DELETE /api/categories/:id` | Admin | `204` (409 si tiene productos) |
| `GET /api/products` | Admin, vendedor | Listado paginado con stock y costo (`q`, `categoryId`, `active`) |
| `GET /api/products/:id` | Admin, vendedor | `{ product }` |
| `POST /api/products` | Admin | `201 { product }` — variantes sin stock (empiezan en 0) |
| `PATCH /api/products/:id` | Admin | `{ product }` — variantes con `_id` conservan su stock |
| `DELETE /api/products/:id` | Admin | `204` (409 si tiene stock o movimientos) |
| `POST /api/products/:id/image` | Admin | `{ product }` — multipart, campo `image` (JPG/PNG/WebP, máx. 5 MB) |
| `DELETE /api/products/:id/image` | Admin | `{ product }` sin imagen |
| `POST /api/products/import` | Admin | multipart, campo `file` (CSV). `?dryRun=true` = vista previa. `{ rows, valid[], errors[{ line, sku, column, message }], created }` |
| `POST /api/movements` | Admin: entrada, salida, ajuste · Vendedor: solo salida | `201 { movement, product, variant }`. Body: `{ type, productId, variantId, quantity }` (entrada/salida) o `{ type: 'ajuste', productId, variantId, countedStock }`; `reference` opcional. 409 `INSUFFICIENT_STOCK` solo si `ALLOW_NEGATIVE_STOCK=false` |
| `GET /api/movements` | Admin | Listado paginado, más reciente primero (`from`, `to`, `type`, `productId`) |
| `GET /api/products/:id/kardex` | Admin, vendedor | `{ product, items, page, total… }` en orden cronológico (`variantId` opcional) |
| `GET /api/products/alerts` | Admin, vendedor | `{ items }`: variantes en o bajo su stock mínimo |
| `GET /api/movements/settings` | Admin, vendedor | `{ allowNegativeStock }`: si el frontend debe bloquear ventas sin stock |
| `GET /api/catalog` | Público | `{ items, page, limit, total, pages, category }`. Filtros: `q`, `category` (slug), `minPrice`, `maxPrice`, `tag` (nuevo, oferta), `available`; `sort`: relevancia, precio-asc, precio-desc, nombre, recientes |
| `GET /api/catalog/:slug` | Público | `{ product }` con sus variantes; 404 si no existe o está inactivo |
| `GET /api/quotations` | Admin, vendedor | Listado paginado, más reciente primero (`status`, `q`, `from`, `to`). `q` busca por código, nombre o teléfono |
| `GET /api/quotations/:id` | Admin, vendedor | `{ quotation }` con historial y stock actual de cada ítem |
| `POST /api/quotations` | Admin, vendedor | `201 { quotation }`. Body: `{ customer: { name, phone }, items: [{ productId, variantId, quantity }] }`; el precio lo pone el servidor |
| `PATCH /api/quotations/:id` | Admin, vendedor | `{ customer?, items? }`, solo en recibida o confirmada. 409 `QUOTATION_LOCKED`, `QUOTATION_CHANGED` |
| `PATCH /api/quotations/:id/status` | Admin, vendedor | `{ status }`. "vendida" descuenta inventario. 409 `INVALID_TRANSITION`, `ITEM_UNAVAILABLE`, `INSUFFICIENT_STOCK` |
| `GET /api/reports/stock-minimo` | Admin | Variantes en o bajo su mínimo y cuánto falta (`categoryId`) |
| `GET /api/reports/mas-vendidos` | Admin | Unidades e ingresos por producto, días de cobertura y rotación (`from`, `to`, `categoryId`, `limit`) |
| `GET /api/reports/sin-movimiento` | Admin | Productos con stock que no se venden y su valor al costo (`days`, `categoryId`) |
| `GET /api/reports/conversion` | Admin | Cotizaciones por estado, tasas y montos (`from`, `to`) |

Autenticación: cabecera `Authorization: Bearer <token>`. El token dura 8 horas.

### Tiempo real (Socket.io)

Conexión: `io({ auth: { token } })` para el panel (entra a la sala `staff`); sin token para el catálogo.

| Evento | Quién lo recibe | Contenido |
|---|---|---|
| `stock:updated` | Todos, después de cada movimiento. El panel recibe el stock real; los visitantes, nunca menos de 0 | `{ productId, variantId, stock, productStock, lastUnits, productLastUnits }` |
| `stock:low` | Solo `staff`, cuando una variante cruza hacia su stock mínimo | `{ productId, variantId, sku, name, label, stock, stockMin }` |

### Imágenes

- **Producción:** `S3_BUCKET_IMAGES` (bucket privado) e `IMAGES_BASE_URL` (CloudFront). Las
  credenciales vienen del rol de IAM de EC2. Sin bucket, la subida responde 503.
- **Desarrollo:** sin `S3_BUCKET_IMAGES`, las imágenes se guardan en `UPLOADS_DIR` (por defecto
  `Backend/uploads/`, ignorada por git) y se sirven en `/api/uploads/...`, que el proxy de Vite ya reenvía.

### Importación CSV

Columnas: `sku;nombre;categoria;precio;costo;stock_minimo;descripcion;etiquetas;activo;variante_sku;color;tamano;modelo`
(obligatorias las cuatro primeras). Acepta archivos de Excel con `;` y coma decimal. Varias filas con
el mismo `sku` = variantes. El stock no se importa (empieza en 0). Detalle en `docs/BITACORA.md`.
