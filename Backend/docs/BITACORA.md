# Bitácora del backend

Registro de lo que se agrega en cada incremento del plan, con el motivo de cada decisión.
Cada entrada indica la fecha, la rama y los archivos afectados.

| Semanas | Incremento | Estado |
|---|---|---|
| 1–2 | 1. Arquitectura y autenticación | ✅ Código y pruebas completos · ⏳ despliegue de prueba en EC2 pendiente (guía lista) |
| 3–4 | 2. Productos e importación | ✅ Backend completo: CRUD, imagen (S3 / local en desarrollo) e importación CSV · ⏳ crear el bucket de S3 en AWS |
| 5–6 | 3. Inventario | ✅ Backend completo: movimientos, kárdex, alertas de stock mínimo y Socket.io |
| 7–8 | 4. Catálogo público | ✅ Backend completo: búsqueda, filtros, detalle por slug e índices |
| 9 | 5. Cotizaciones | ✅ Backend completo: crear, editar, estados y conversión en venta |
| 10 | 6. Reportes y validación | ✅ Backend de reportes completo · ⏳ validación con el propietario |
| 11 | 7. Go-Live | Pendiente |

---

## Incremento 1 — Arquitectura y autenticación (semanas 1–2)

- **Fecha:** 8 de noviembre de 2026
- **Rama:** `inc-1/auth` (la misma del frontend; se fusiona a `main` al cierre del incremento)
- **Entregable del plan:** `config/`, `middlewares/`, módulos `auth` y `users`, los 5 modelos,
  despliegue de prueba en EC2.

### 1. Proyecto base

| Archivo | Qué se agregó |
|---|---|
| `package.json` | Dependencias: `express@5`, `mongoose@9`, `jsonwebtoken`, `bcryptjs`, `helmet`, `express-rate-limit`, `cors`, `socket.io`, `zod@4`, `multer@2`, `@aws-sdk/client-s3`. Desarrollo: `jest@30`, `supertest`, `mongodb-memory-server`. Scripts `dev`, `start`, `test`, `seed:admin`. |
| `.env.example` | Todas las variables con explicación (Mongo, JWT, bcrypt, CORS, proxy, límite de login, S3). |
| `.gitignore` | Excluye `node_modules/`, `.env`, `coverage/`. |
| `README.md` | Puesta en marcha, scripts, estructura y contrato de la API. |

**Decisiones**
- **CommonJS** (`require`) en lugar de ES Modules: Jest funciona sin configuración experimental.
- **Express 5**: los errores de funciones `async` llegan solos a `errorHandler`; no hace falta
  envolver cada controlador en `try/catch` ni usar `express-async-handler`.
- **`bcryptjs`** en lugar de `bcrypt`: es la misma función de hash, pero en JavaScript puro; no
  necesita compilar código nativo en EC2 ni en GitHub Actions.
- **`zod`** para validar la entrada (el documento dice "valida body, params y query" sin nombrar
  librería). Se configuró con los mensajes en español (`z.locales.es()`).
- No se usa `dotenv`: Node ≥ 20.12 trae `process.loadEnvFile()`.
- La carpeta se llama `Backend/` (la arquitectura la llama `server/`), igual que `Frontend/` ↔ `client/`.

### 2. Configuración (`src/config/`)

| Archivo | Qué se agregó |
|---|---|
| `env.js` | Único lugar que lee `process.env`. Valida con zod (p. ej. `JWT_SECRET` ≥ 32 caracteres, `MONGODB_URI` obligatoria) y convierte tipos. Si falta algo, el proceso termina al arrancar con la lista de errores. En pruebas usa valores por defecto. |
| `db.js` | `connectDB`, `disconnectDB`, `isDBConnected` (para `/api/health`). Registra desconexiones y reconexiones. |
| `s3.js` | Cliente de S3 creado al primer uso, **sin llaves**: en EC2 toma las credenciales del rol de IAM. La subida en sí llega en el incremento 2. |

### 3. Utilidades (`src/utils/`)

| Archivo | Qué hace |
|---|---|
| `AppError.js` | Error con `status`, `code` y `message` en español; atajos `badRequest`, `unauthorized`, `forbidden`, `notFound`, `conflict`. |
| `logger.js` | Logs con fecha y nivel a stdout/stderr (PM2 los guarda). Silencioso en pruebas. |
| `pagination.js` | Esquema `?page=&limit=` (máx. 100) y respuesta `{ items, page, limit, total, pages }`. |
| `jwt.js` | `signToken` / `verifyToken` con algoritmo fijo HS256. Payload: `{ sub, role }`. |
| `roles.js` | `ROLES` (`admin`, `vendedor`), iguales a `Frontend/src/utils/roles.js`. |
| `slugify.js` | "Útiles Escolares" → `utiles-escolares` (categorías y productos). |
| `uuid.js` | `randomUUID()` de Node, para nombrar imágenes en S3. |

### 4. Middlewares (`src/middlewares/`)

| Archivo | Qué hace |
|---|---|
| `auth.js` | Lee `Authorization: Bearer <token>`, verifica el JWT y **consulta al usuario en la base**: si fue desactivado, el token deja de servir al instante. Códigos: `TOKEN_MISSING`, `TOKEN_INVALID`, `TOKEN_EXPIRED`, `USER_INACTIVE` (todos 401). Carga `req.user = { id, name, email, role }`. |
| `requireRole.js` | `requireRole('admin')` o varios roles → 403 si no corresponde. |
| `validate.js` | `validate({ body, params, query })` con zod. Junta todos los errores en `details: [{ field, message }]` (p. ej. `body.email`). Deja los datos limpios en `req.validated` (en Express 5 `req.query` es de solo lectura). |
| `upload.js` | `uploadImage` (JPG/PNG/WebP, 5 MB, campo `image`) y `uploadCsv` (2 MB, campo `file`), en memoria. Se usan en el incremento 2. |
| `errorHandler.js` | Respuesta uniforme `{ error: { code, message, details? } }`. Traduce JSON mal formado, errores de validación y de id de Mongoose, clave duplicada (409) y errores de multer. Un error inesperado responde 500 genérico y se registra completo en el log, sin filtrar detalles al cliente. Incluye `notFound` para rutas inexistentes. |

**Decisión:** el formato `error.message` es el que ya lee el frontend (`Frontend/src/api/http.js`).

### 5. Los 5 modelos (Arquitectura §5 y §6)

| Archivo | Campos e índices | Reglas que ya aplica el esquema |
|---|---|---|
| `modules/users/users.model.js` | name, email, passwordHash, role, active · **email único** | `passwordHash` con `select: false` y eliminado de `toJSON`; email en minúsculas. |
| `modules/categories/categories.model.js` | name, slug, description · **slug único** | Slug automático desde el nombre. |
| `modules/products/products.model.js` | sku, name, slug, description, categoryId, price, cost, imageUrl, tags, stockMin, active, variants[{ sku, color, size, model, stock }] · **categoryId; texto en name (español); variants.sku**; sku y slug únicos | Al menos una variante: si no se envía ninguna, se crea la "Única" con el SKU del producto. Stock de variante entero ≥ 0. `stock` del producto es **virtual** (suma de variantes, no se guarda). `label` de la variante ("Azul · A4" o "Única"). |
| `modules/movements/movements.model.js` | type, reason, productId, variantId, quantity, stockAfter, reference, userId, createdAt · **productId + variantId + createdAt** | Solo inserción (sin `updatedAt`). Motivo coherente con el tipo (entrada→compra; salida→venta/cotización; ajuste→conteo). Entrada/salida con cantidad > 0; ajuste con signo y ≠ 0. `stockAfter` ≥ 0. |
| `modules/quotations/quotations.model.js` | code, customer{name, phone}, items[{ productId, variantId, name, price, quantity }], total, status, history[], createdBy · **status + createdAt**; code único | Al menos un ítem. `total` calculado en centavos (sin errores de redondeo). Primer estado registrado en `history`. `canTransition(de, a)` con la máquina de estados recibida → confirmada → vendida / cancelada. |
| `src/models.js` | Registra los 5 modelos para que sus índices se creen al arrancar. | |

**Decisiones**
- Se agregó **`slug` a products** aunque la tabla §6 no lo lista, porque el endpoint
  `GET /api/catalog/:slug` lo necesita (incremento 4). Se genera con nombre + SKU para que sea único.
- Los estados de la cotización se guardan en minúsculas (`recibida`, `confirmada`, `vendida`,
  `cancelada`), igual que roles y tipos de movimiento; el frontend los muestra con mayúscula.
- Solo se crearon los modelos de categories, products, movements y quotations; sus rutas, servicios
  y validaciones llegan en sus incrementos.

### 6. Módulo `users` (`/api/users`, solo admin)

| Archivo | Qué hace |
|---|---|
| `users.schema.js` | Reglas: nombre 2–80, correo válido (se normaliza a minúsculas), contraseña ≥ 8 y ≤ 72 bytes (límite real de bcrypt), rol `admin`/`vendedor`. El PATCH rechaza campos desconocidos y cuerpo vacío. Filtros de listado `q`, `role`, `active`. |
| `users.service.js` | `list`, `getById`, `create`, `update`. Hash con bcrypt (costo `BCRYPT_ROUNDS`). Correo repetido → 409 `EMAIL_TAKEN`. Un admin **no puede desactivarse ni cambiarse el rol a sí mismo** (así el sistema nunca queda sin administrador). |
| `users.controller.js` | Respuestas `{ user }` y listado paginado; alta con 201. |
| `users.routes.js` | `GET /`, `GET /:id`, `POST /`, `PATCH /:id`, todas con `auth` + `requireRole(admin)`. |

**Decisión:** no hay `DELETE`. Un usuario se desactiva (`active: false`) para conservar la trazabilidad
de los movimientos y cotizaciones que registró.

### 7. Módulo `auth` (`/api/auth`)

| Archivo | Qué hace |
|---|---|
| `auth.schema.js` | Login `{ email, password }`. |
| `auth.service.js` | `login`: compara con bcrypt; correo inexistente y contraseña incorrecta dan **el mismo** 401 `INVALID_CREDENTIALS`, y se compara contra un hash de relleno para que el tiempo de respuesta no revele qué correos existen. Usuario desactivado → 403 `USER_INACTIVE`. `me`: usuario actual. |
| `auth.controller.js` | `POST /login → { token, user }`, `GET /me → { user }` (contrato de `Frontend/src/api/auth.js`). |
| `auth.routes.js` | `express-rate-limit` en el login: 10 intentos **fallidos** por IP cada 15 minutos (los correctos no cuentan) → 429 `TOO_MANY_ATTEMPTS`. |

### 8. Aplicación, servidor y tiempo real

| Archivo | Qué hace |
|---|---|
| `src/app.js` | `createApp()`: `trust proxy` (CloudFront), `helmet`, CORS solo si `CORS_ORIGIN` tiene valores, JSON hasta 1 MB, `GET /api/health`, rutas, 404 y `errorHandler`. Es una fábrica para que cada archivo de pruebas tenga su propia app. |
| `src/server.js` | Conecta a Atlas, crea HTTP + Socket.io, escucha en `PORT`, avisa `ready` a PM2 y apaga en orden con SIGINT/SIGTERM (cierra sockets, HTTP y Mongo; fuerza la salida a los 10 s). |
| `src/sockets/stock.js` | Conexión de Socket.io lista: quien envía un JWT válido (`io({ auth: { token } })`) entra a la sala `staff`; los visitantes del catálogo se conectan sin token. Funciones `emitStockUpdated` y `emitStockLow` preparadas para movements (incremento 3). No escucha eventos del cliente. |
| `ecosystem.config.js` | PM2 en modo cluster con **1 instancia** + `wait_ready`: `pm2 reload` levanta la nueva antes de apagar la vieja. Una sola instancia porque Socket.io con varias necesita sesiones sticky. |
| `scripts/create-admin.js` | `npm run seed:admin` crea el primer administrador (no hay registro público). La contraseña va por variable `ADMIN_PASSWORD`; si el correo existe no hace nada. |

### 9. Pruebas (`tests/`) — 74 pruebas, 4 archivos

| Archivo | Qué cubre |
|---|---|
| `helpers/db.js` | MongoDB en memoria por archivo, índices creados, colecciones vacías entre pruebas. |
| `helpers/factories.js` | `createUser`, `loginAs(rol)` (usuario + cabecera `Authorization`). |
| `auth/auth.test.js` | Login correcto (JWT de 8 h, sin passwordHash), correo sin distinguir mayúsculas, mismo error para clave mala y correo inexistente, usuario desactivado, validación, JSON mal formado, límite de intentos (429). `/me` con token válido, sin token, alterado, firmado con otro secreto, vencido y de usuario desactivado. Health, 404 y cabeceras de helmet. |
| `users/users.test.js` | 401 sin sesión, 403 para vendedor; listado paginado, filtros y validación de query; detalle, 404 y 400; alta (hash bcrypt guardado, luego puede iniciar sesión), correo repetido, validaciones; PATCH de rol/nombre, cambio de contraseña, desactivación, protección contra auto-desactivarse/auto-degradarse, correo repetido, cuerpo vacío o campos desconocidos. |
| `middlewares/middlewares.test.js` | `requireRole`, `validate` (limpieza, errores de todas las fuentes, mensajes en español), `errorHandler` (AppError, async, 500 sin filtrar datos, errores de Mongoose), `upload` (acepta PNG, rechaza otros tipos), `extractToken`. |
| `models/models.test.js` | Reglas e índices de los 5 modelos (variante "Única", stock virtual, stock negativo/decimal, motivo vs. tipo, ajuste ≠ 0, total de la cotización, transiciones de estado, índices de §6). |

**Problema encontrado y solución:** con Jest, el driver de MongoDB 7 no lograba conectarse
("Missing required sub-document 'driver'"). La causa: el driver carga el módulo `os` con
`import()` dinámico, que Jest en modo CommonJS no soporta, y el saludo inicial al servidor salía
vacío. Se resolvió entregándole el módulo con la opción pública `runtimeAdapters: { os }` solo en
`tests/helpers/db.js`; en ejecución normal (`npm start`) no hace falta.

> La primera ejecución de `npm test` descarga el binario de MongoDB (~100 MB, unos minutos). Luego
> la suite completa tarda ~10 s.

### 10. Verificación realizada

- `npm test` → **4 archivos, 74 pruebas, todas pasan**.
- Arranque real con `node src/server.js` contra un MongoDB local:
  - `npm run seed:admin` crea el admin; repetirlo no duplica; datos inválidos muestran los errores.
  - `GET /api/health` → `{"status":"ok","db":true}`.
  - `POST /api/auth/login` → token + usuario; con clave incorrecta → `INVALID_CREDENTIALS`.
  - `GET /api/auth/me` con el token → usuario. `POST /api/users` → vendedor creado.
  - Handshake de Socket.io en `/socket.io/` responde.
  - SIGINT → cierre ordenado (sockets, HTTP, Mongo).

### 11. Corrección: alerta de secretos de GitHub

- **Qué pasó:** después del primer push del backend, GitHub *secret scanning* marcó
  `Backend/.env.example` línea 7 como "URI de MongoDB Atlas con credenciales".
- **Qué era:** un valor de **ejemplo** (usuario "USUARIO", clave "CLAVE" y un cluster ficticio), no una
  credencial real. El `.env` real nunca se ha subido (está en `.gitignore`). No hace falta rotar nada.
- **Corrección:** `MONGODB_URI` queda vacía en `.env.example`, con instrucciones de dónde copiarla
  (solo al `.env`). Los ejemplos de contraseña de `README.md` y `DESPLIEGUE_EC2.md` se cambiaron por
  `<tu-contraseña>`.
- **Historial:** se reescribió la rama `inc-1/auth` (los commits del backend se unieron en uno solo
  y se subió con `--force-with-lease`) para que ese valor no quede en ningún commit.
- **Regla desde ahora:** los archivos del repositorio no llevan valores con forma de credencial,
  ni siquiera de ejemplo: las variables secretas van vacías en `.env.example`.

### 12. Pendiente del incremento 1

- **Despliegue de prueba en EC2**: requiere la cuenta de AWS y Atlas; los pasos están en
  [`DESPLIEGUE_EC2.md`](DESPLIEGUE_EC2.md) con una lista de verificación.
- Probar el login del frontend contra este backend (`Frontend` → `npm run dev`, backend en el puerto 3000).

---

## Incremento 2 — Productos e importación (semanas 3–4) · parte 1: CRUD

- **Fecha:** 13 de noviembre de 2026
- **Rama:** `inc-2/products` (sale de `inc-1/auth`, que aún no se fusiona a `main`)
- **Entregable del plan:** categories, products, variantes, subida a S3, importación CSV.
  En esta parte: **CRUD de categorías y de productos con variantes**. Quedan S3 e importación CSV.

### 1. Módulo `categories` (`/api/categories`)

| Archivo | Qué hace |
|---|---|
| `categories.schema.js` | Nombre 2–60, descripción hasta 300, slug opcional (minúsculas, números y guiones). El PATCH rechaza campos desconocidos y cuerpo vacío. |
| `categories.service.js` | `list` (ordenada por nombre, con `productCount` calculado con una agregación), `create`, `update`, `remove`. Nombre o slug repetido → 409 `CATEGORY_TAKEN`. **No se elimina una categoría con productos** → 409 `CATEGORY_IN_USE`, con la cantidad en el mensaje. |
| `categories.controller.js` / `categories.routes.js` | `GET` público; `POST`, `PATCH`, `DELETE` solo admin. `DELETE` responde 204. |

**Decisiones**
- El listado no se pagina: una papelería tiene decenas de categorías, no miles.
- El slug **no cambia** al renombrar, para no romper enlaces ya compartidos (`/categoria/:slug`).

### 2. Módulo `products` (`/api/products`)

| Archivo | Qué hace |
|---|---|
| `products.schema.js` | SKU (letras, números, `.`, `-`, `_`; se guarda en mayúsculas), nombre, categoría, precio y costo con **máximo 2 decimales**, `stockMin` entero, etiquetas `nuevo`/`oferta`, `active`, hasta 50 variantes sin SKUs repetidos. **No acepta `stock`**: se rechaza con 400. Filtros del listado: `q`, `categoryId`, `active`, paginación. |
| `products.service.js` | Reglas de negocio (abajo). Categoría inexistente → 400 `CATEGORY_NOT_FOUND`. SKU usado por otro producto (como SKU principal o de variante) → 409 `SKU_TAKEN` indicando qué producto lo usa. |
| `products.controller.js` / `products.routes.js` | `GET` (lista y detalle) para admin y vendedor; `POST`, `PATCH`, `DELETE` solo admin. |
| `products.model.js` | Se agregó el virtual `category` (se puebla con nombre y slug sin cambiar `categoryId`) y se activó `toJSON` con virtuales en las variantes para que llegue su `label` ("Azul · A4" / "Única"). |

**Reglas de las variantes (Arquitectura §5: el stock solo cambia por movimientos)**
- Al **crear**, toda variante empieza con stock 0. Sin variantes → se crea la "Única".
- Al **editar**, las variantes se envían completas:
  - con `_id` → se actualizan SKU/color/tamaño/modelo y **conservan su stock**;
  - sin `_id` → variante nueva con stock 0;
  - las que no se envían se eliminan, **salvo que tengan stock** → 409 `VARIANT_HAS_STOCK`
    (hay que registrar antes un ajuste a 0, incremento 3);
  - un `_id` de otro producto → 400 `VARIANT_NOT_FOUND`.
- **Eliminar** un producto: 409 si tiene stock (`PRODUCT_HAS_STOCK`) o movimientos en el kárdex
  (`PRODUCT_HAS_MOVEMENTS`); en esos casos se desactiva (`active: false`).

### 3. Pruebas nuevas — total: 6 archivos, 99 pruebas, todas pasan

| Archivo | Qué cubre |
|---|---|
| `tests/categories/categories.test.js` | Listado público con `productCount`; creación con slug automático; 401/403; duplicado 409; validación; edición conserva el slug; 404; eliminar vacía (204) y con productos (409). |
| `tests/products/products.test.js` | Creación con variante "Única" y con variantes en 0; rechazo de `stock`; precio con 3 decimales, SKU inválido, categoría inexistente; SKU repetido de producto y de variante; vendedor no crea; listado con stock total, costo y categoría; búsqueda por nombre y por SKU de variante; filtros; edición conservando stock; no quitar variante con stock; variante ajena; eliminar sin stock, con stock y con movimientos. |

### 4. Verificación manual

Backend en el puerto 3999 con un MongoDB temporal (sin tocar la base real) + frontend:
crear categoría → crear producto con 2 variantes → ver listado → abrir edición. Todo correcto.

### 5. Pendiente del incremento 2

- `POST /api/products/:id/image` → subida a S3 (necesita el bucket y el rol de IAM).
- `POST /api/products/import` → importación CSV con reporte de errores por fila.

---

## Incremento 2 — parte 2: imagen del producto e importación CSV

- **Fecha:** 4 de diciembre de 2026
- **Rama:** `inc-2/products` (la misma carpeta la usa la sesión que hizo el frontend de esta parte)
- **Con esto el backend del incremento 2 queda completo.** Solo falta crear el bucket en AWS.

> El primer borrador de estos archivos lo empezó otra sesión de trabajo. Esta sesión lo revisó,
> corrigió dos fallas que encontraron las pruebas (ver §4) y escribió las pruebas.

### 1. Imagen del producto

| Archivo | Qué hace |
|---|---|
| `src/utils/imageStorage.js` | Guarda y borra imágenes. **Con `S3_BUCKET_IMAGES`** sube a S3 con la clave `products/<id>/<uuid>.<ext>`, `Content-Type` correcto y caché de un año (el nombre cambia en cada subida). La URL pública usa `IMAGES_BASE_URL` (CloudFront) o la del bucket. **Sin bucket y fuera de producción** guarda en `UPLOADS_DIR` y la API la sirve en `/api/uploads/...` (para desarrollar sin AWS). **En producción sin bucket** responde 503 `STORAGE_NOT_CONFIGURED`: nunca escribe en el disco de EC2. |
| `products.service.js` | `setImage` guarda la nueva imagen y **después** borra la anterior (si algo falla, el producto no queda sin imagen). `removeImage` la quita. Al eliminar un producto se borra también su imagen. |
| `products.routes.js` / `products.controller.js` | `POST /api/products/:id/image` (campo `image`) y `DELETE /api/products/:id/image`, solo admin. Devuelven `{ product }`. |
| `middlewares/upload.js` | JPG, PNG o WebP hasta 5 MB, en memoria. |
| `config/env.js` | `IMAGES_BASE_URL` (opcional) y `UPLOADS_DIR` (por defecto `uploads/`, ignorada por git). |
| `app.js` | Monta `/api/uploads` **solo** en modo local. |

**Seguridad**
- El tipo se comprueba por los **primeros bytes** del archivo, no por la extensión ni por lo que diga
  el navegador. SVG y GIF no se aceptan (un SVG puede llevar código).
- `imageUrl` no se puede escribir con `PATCH`: solo lo cambia la subida.
- Al borrar, solo se aceptan claves con la forma exacta que genera el servidor.

### 2. Importación CSV (`POST /api/products/import`)

| Archivo | Qué hace |
|---|---|
| `src/utils/csv.js` | Lector de CSV sin dependencias: detecta `;` o `,`, comillas según RFC 4180 (separadores y saltos de línea dentro del campo), quita el BOM y, si el archivo no es UTF-8, lo lee como **Windows-1252** (lo que guarda Excel en Windows). Ignora las filas vacías `;;;;` que deja Excel. Numera las filas como las ve el usuario (la cabecera es la 1). |
| `products.import.js` | Convierte filas en productos y los valida con las **mismas reglas** que `POST /api/products`. |
| `products.schema.js` | `?dryRun=true` para la vista previa. |

**Formato del archivo**

```
sku;nombre;categoria;precio;costo;stock_minimo;descripcion;etiquetas;activo;variante_sku;color;tamano;modelo
```

- Obligatorias: `sku`, `nombre`, `categoria`, `precio`. Las cabeceras aceptan mayúsculas, tildes y
  algunos sinónimos (`codigo`, `pvp`, `talla`…). Las columnas desconocidas se ignoran y se avisan.
- `categoria`: nombre o slug de una categoría **existente** (sin importar mayúsculas ni tildes).
- `precio`/`costo`: `1.50`, `1,50` o `$ 1.50`. Máximo 2 decimales.
- `etiquetas`: `nuevo`, `oferta` o ambas. `activo`: `si`/`no` (vacío = sí).
- **Variantes:** varias filas con el mismo `sku` forman un producto con varias variantes.
- **El stock no se importa:** empieza en 0 y se carga con movimientos de entrada (incremento 3),
  para que el kárdex registre de dónde salió cada unidad.

**Comportamiento**
1. Vista previa (`?dryRun=true`): valida todo y no guarda nada.
2. Importar: crea los productos válidos y reporta los demás. Un producto con un error no se crea
   (no se crean productos a medias).
3. Errores por fila: `{ line, sku, column, message }`, ordenados por línea. Se detectan SKU faltante,
   categoría inexistente, precio inválido, etiqueta o `activo` inválidos, SKU repetido dentro del
   archivo y SKU que ya existe en la base (la importación **no modifica** productos existentes).
4. Errores del archivo completo (400): faltan columnas obligatorias, vacío o solo cabecera, más de
   1000 filas, sin archivo, archivo que no es CSV.

Respuesta: `{ dryRun, delimiter, rows, ignoredColumns, valid[], invalidProducts, errors[], created }`;
201 si se creó algo, 200 en la vista previa.

### 3. Pruebas nuevas — total: 11 archivos, 141 pruebas, todas pasan

| Archivo | Qué cubre |
|---|---|
| `tests/utils/csv.test.js` | `;` y `,`, comillas, números de línea, BOM, Windows-1252, filas vacías. |
| `tests/utils/imageStorage.test.js` | Detección de PNG/JPG/WebP; rechazo de texto, GIF, SVG y vacío; claves válidas y rechazo de `../`; 503 en producción sin bucket. |
| `tests/products/images.test.js` | Modo local: subir, servir, reemplazar (borra la anterior), archivo falso, GIF, más de 5 MB, sin archivo, producto inexistente sin dejar archivos, solo admin, `PATCH` no acepta `imageUrl`, quitar imagen, borrar producto borra imagen. |
| `tests/products/images-s3.test.js` | Modo S3 con un cliente falso (sin AWS): clave, bucket, `Content-Type`, caché, URL de CloudFront; al reemplazar se borra la anterior; si S3 falla, 502 y el producto conserva su imagen; `/api/uploads` no existe con S3. |
| `tests/products/import.test.js` | Vista previa sin guardar; importación con variantes y stock 0; categoría por nombre con o sin tildes; errores por línea y columna (los válidos se crean igual); filas repetidas sin variante; separador `,` y columnas ignoradas; columnas faltantes; vacío; más de 1000 filas; sin archivo; PDF; `.csv` como `application/octet-stream`; solo admin. |

### 4. Fallas encontradas por las pruebas y corregidas

- **Error de S3 respondía 500 genérico.** Ahora responde **502 `STORAGE_ERROR`** con un mensaje claro;
  el detalle técnico queda en el log.
- **La ruta `/api/uploads/../../.env` pasaba como clave al borrar.** No era explotable (nadie puede
  escribir `imageUrl` a mano), pero ahora la clave se valida con la forma exacta que genera el servidor.

### 5. Verificación con el servidor real

Servidor en el puerto 3999 con MongoDB temporal, S3 desactivado e imágenes en una carpeta temporal
(sin tocar la base ni el bucket reales):
- CSV guardado como en Excel en español (`;`, coma decimal, Windows-1252, fila vacía al final):
  la vista previa muestra 2 productos válidos (uno con 2 variantes) y el error de la línea 5
  (categoría "Juguetes" no existe); al importar se crean con stock 0.
- Imagen PNG: se sube, se sirve con `image/png`, un archivo falso se rechaza y al quitarla responde 404.

### 6. Para activar S3 (pendiente en AWS)

1. Crear el bucket privado (p. ej. `jean-fabri-imagenes`) en `us-east-1`.
2. Dar al rol de IAM de EC2 permiso `s3:PutObject` y `s3:DeleteObject` sobre `products/*`.
3. En CloudFront, servir el bucket con Origin Access Control.
4. En el `.env` de EC2: `S3_BUCKET_IMAGES=...` y `IMAGES_BASE_URL=https://<dominio-cloudfront>`.

### 7. Regla: ningún archivo `.env` en el repositorio

Decisión del autor (4 de diciembre de 2026): los archivos `.env`, **incluida la plantilla
`.env.example`**, existen solo en local. La plantilla ya había salido del repositorio en el commit
`bbe747a` y no se vuelve a agregar.
- `.gitignore` ahora ignora `.env` y `.env.*` (cualquier variante).
- La lista de variables, con su uso y valor por defecto, está en la tabla "Variables de entorno"
  del `README.md`. `DESPLIEGUE_EC2.md` y el mensaje de error de `config/env.js` apuntan ahí.
- Esto reemplaza la regla anterior de §11 del incremento 1 ("las variables secretas van vacías en
  `.env.example`").

---

## Integración continua: pruebas en GitHub Actions

- **Fecha:** 4 de diciembre de 2026 · **Rama:** `inc-2/products` (PR #4)
- **Por qué ahora:** la arquitectura (§10) pide que las pruebas corran en GitHub Actions en cada push
  y bloqueen el despliegue si fallan. Los workflows de despliegue llegan en el incremento 7; este
  es la base de la que dependerán.

| Archivo | Qué hace |
|---|---|
| `.github/workflows/ci.yml` (raíz del repo) | Corre en cada push a `main`, en cada pull request y a mano (*Run workflow*). Dos trabajos en paralelo: **Backend (Jest)** y **Frontend (Vitest + build)**. |

**Trabajo del backend**
1. `npm ci` con Node 22 (la misma versión de EC2) y caché de `node_modules` por `package-lock.json`.
2. **Precarga de MongoDB:** descarga el binario de `mongodb-memory-server` antes de Jest, porque
   la descarga dentro de la primera prueba podría pasar el límite de 30 s. El binario (~100 MB) se
   guarda en caché (`actions/cache`), así que solo se descarga la primera vez.
3. `npm test -- --ci`.

**Decisiones**
- **Sin secretos ni `.env`:** las pruebas usan MongoDB en memoria, un JWT de pruebas y almacenamiento
  local de imágenes (S3 se prueba con un cliente simulado). No se configuró ningún *secret* en GitHub.
- Permisos mínimos (`contents: read`). Un push nuevo cancela la corrida anterior de la misma rama.
- Versiones de las acciones oficiales vigentes a la fecha: `checkout@v7`, `setup-node@v7`, `cache@v6`.
- Sin filtro por carpetas: ambas suites tardan menos de un minuto, y así el estado del PR siempre
  muestra los dos resultados.

**Pendiente (configuración en GitHub, la hace el dueño del repo):** en *Settings → Branches → Branch
protection rules* de `main`, marcar como obligatorios los checks **Backend (Jest)** y
**Frontend (Vitest + build)** para que no se pueda fusionar un PR con pruebas fallando.

---

## Corrección: la plantilla CSV se abría mal en Excel

- **Fecha:** 4 de diciembre de 2026 · **Rama:** `fix/plantilla-csv`
- **Problema:** en un equipo cuyo Excel separa columnas con **coma** (configuración regional con
  punto decimal), la plantilla (`;` y precios `1,50`) se abría cortada en cada coma: `1,50` quedaba
  repartido en dos columnas.
- **Solución:**
  - La plantilla empieza con la línea **`sep=;`**, que le dice a Excel qué separador usar sin
    importar la configuración regional (Excel la oculta al abrir).
  - Los precios de ejemplo van con **punto decimal** y la plantilla no tiene ninguna coma.
  - Se descarga **sin BOM** (con BOM, Excel ignora `sep=`), y por eso los ejemplos van sin tildes
    ni "ñ". Las categorías se reconocen igual ("Utiles escolares" = "Útiles escolares").
  - La pantalla de importación recomienda guardar con **"CSV UTF-8"** para conservar tildes.
  - `utils/csv.js` (backend) reconoce la línea `sep=` al inicio, usa ese separador y la salta; la
    cabecera sigue siendo la línea 1 en los mensajes de error, igual que la muestra Excel.
- **Pruebas:** 2 nuevas en `tests/utils/csv.test.js` (backend) y 4 de la plantilla en
  `ImportCsvPage.test.jsx` (frontend: `sep=;`, sin comas, solo ASCII, 13 columnas y punto decimal).
- **Verificación:** el archivo exacto que descarga el botón se importó en el servidor real (vista
  previa: 3 productos válidos, el esferográfico con 2 variantes, sin errores). Falta confirmarlo
  abriéndolo en Excel.

---

## Incremento 3 — Inventario (semanas 5–6) · backend

- **Fecha:** 11 de diciembre de 2026 · **Rama:** `inc-3/inventory`
- **Entregable del plan:** movements, `sockets/stock.js`, kárdex, alertas de stock mínimo.
- El frontend de este incremento lo hace otra sesión en la misma rama; el contrato de la API se
  acordó antes de empezar (tabla del README).

### 1. Módulo `movements`

| Archivo | Qué hace |
|---|---|
| `movements.schema.js` | Entrada/salida con `quantity` (entero ≥ 1); ajuste con `countedStock` (lo que se contó, ≥ 0); `reference` opcional. **El motivo no se envía**: se deduce del tipo (entrada → compra, salida → venta, ajuste → conteo). Filtros del listado: `from`, `to` (fechas en hora de Ecuador; `to` incluye todo el día), `type`, `productId`. |
| `movements.service.js` | `applyMovement` (núcleo, lo reutilizarán las cotizaciones con motivo "cotizacion"), `register` (API), `list`, `kardex`, `lowStock`. |
| `movements.controller.js` / `movements.routes.js` | `POST /api/movements` (admin todo; vendedor solo salida) y `GET /api/movements` (admin). |
| `products.routes.js` | `GET /api/products/alerts` y `GET /api/products/:id/kardex` (admin y vendedor). |
| `movements.model.js` | Índices nuevos: `createdAt` y `type + createdAt` para el listado. |
| `products.model.js` | `variantLabel()` para consultas `.lean()` ("Azul · A4" / "Única"). |

### 2. Reglas de negocio (Arquitectura §5)

- **Stock nunca negativo, aun con ventas simultáneas.** La salida es una sola operación atómica de
  MongoDB: `$inc` negativo con la condición `stock >= cantidad` en el mismo filtro. Si no alcanza,
  no cambia nada y responde **409 `INSUFFICIENT_STOCK`** con el stock disponible.
- **Ajuste por conteo:** se fija el stock contado y se guarda la **diferencia con signo** (−3, +2).
  Si el conteo coincide con el stock, responde 400 `COUNT_UNCHANGED` y no registra nada.
- **Cada movimiento guarda `stockAfter`**, leído del mismo resultado de la operación atómica.
- **Sin transacciones, pero consistente:** el movimiento se valida antes de tocar el stock; si la
  inserción fallara igual (p. ej. se cae la conexión), se revierte el stock con la operación
  inversa. Así funciona en Atlas y también con un MongoDB local sin réplica (que no admite
  transacciones).

### 3. Kárdex y alertas

- **Kárdex** (`GET /api/products/:id/kardex`): orden cronológico, filtro por variante, 50 por
  página, con el resumen del producto (stock total y de cada variante). Cada fila trae producto,
  variante (con su etiqueta) y usuario.
- **Alertas** (`GET /api/products/alerts`): variantes de productos activos con `stockMin > 0` y
  `stock <= stockMin`, las de menor stock primero. Es la carga inicial del panel; después llegan en
  vivo por `stock:low`.

### 4. Tiempo real (`sockets/stock.js`)

- Después de cada movimiento: **`stock:updated`** a todos `{ productId, variantId, stock, productStock }`.
- **`stock:low`** solo a la sala `staff`, y solo cuando la variante **cruza** hacia su mínimo (de
  6 a 5 con mínimo 5), no en cada venta posterior; vuelve a avisar si se repone y cruza otra vez.
- **Corrección:** el token ahora se verifica en el handshake (`io.use`). Antes se verificaba
  después de conectar, así que un aviso emitido justo al conectar podía perderse y el cliente no
  sabía cuándo ya estaba en la sala. Un token inválido o de un usuario desactivado conecta como
  visitante (sin `stock:low`).

### 5. Pruebas — total: 13 archivos, 184 pruebas, todas pasan (3 corridas seguidas)

| Archivo | Qué cubre |
|---|---|
| `tests/movements/movements.test.js` | Entrada, salida, stock insuficiente sin efectos, vender todo; **12 ventas simultáneas con 10 en stock → exactamente 10 pasan y cada una ve un stock distinto**; ventas simultáneas de cantidades distintas; ajuste con signo y conteo igual; permisos del vendedor; 9 casos de validación; 404; reversión si falla al guardar; producto con movimientos no se elimina; eventos `stock:updated` y `stock:low` (cruce, no repite, vuelve a avisar, sin mínimo no avisa); listado con filtros de fecha en hora de Ecuador y paginación; kárdex (orden, variante, el stock de cada fila cuadra con la suma); alertas. |
| `tests/sockets/stock.test.js` | Con un cliente real de Socket.io: el panel recibe `stock:updated` y `stock:low`; el catálogo solo `stock:updated`; token falso o usuario desactivado = visitante; una venta rechazada no emite nada. |

Dependencia de desarrollo nueva: `socket.io-client` (solo para las pruebas).

### 6. Verificación con el servidor real

Puerto 3999, MongoDB temporal, un cliente de socket como panel y otro como catálogo:
- Entrada de 15 → **20 ventas en paralelo: 15 aceptadas y 5 rechazadas con 409**, stock 0, nunca
  negativo.
- Ajuste a 8 y venta de 4 → stock 4, por debajo del mínimo 5.
- El panel recibió `stock:low` dos veces (al cruzar en las ventas y al volver a cruzar tras el
  ajuste); el catálogo, ninguna. Ambos recibieron los 18 `stock:updated`.
- Kárdex: 18 movimientos; el último `stockAfter` (4) coincide con el stock. Alertas: la variante
  aparece con stock 4 y mínimo 5.

---

## Cambio: se permite vender sin stock (stock negativo)

- **Fecha:** 11 de diciembre de 2026 · **Rama:** `feat/stock-negativo`
- **Decisión del autor:** "por el momento" la venta no debe bloquearse aunque el stock registrado
  no alcance. Esto **se aparta de la Arquitectura §5** ("el stock nunca queda negativo"), así que se
  hizo como un interruptor y no borrando la regla.

| Archivo | Cambio |
|---|---|
| `config/env.js` | Nueva variable **`ALLOW_NEGATIVE_STOCK`** (`true` por defecto). Con `false` vuelve exactamente el comportamiento anterior (409 `INSUFFICIENT_STOCK`). |
| `movements.service.js` | Con `true`, la salida hace el `$inc` sin la condición `stock >= cantidad`. Sigue siendo **una sola operación atómica**: ventas simultáneas no se pisan y cada una guarda su `stockAfter` correcto. `settings()` informa el modo. |
| `movements.routes.js` | `GET /api/movements/settings` → `{ allowNegativeStock }` (admin y vendedor), para que el frontend sepa si debe bloquear en pantalla. |
| `products.model.js`, `movements.model.js` | El stock de la variante y `stockAfter` ya no tienen mínimo 0 (siguen siendo enteros). Sin esto, editar un producto con stock negativo fallaría. |
| `products.service.js` | "Tener stock" ahora es **distinto de 0**: no se puede quitar una variante en negativo ni eliminar un producto con alguna variante ≠ 0 (aunque sumen 0, p. ej. +2 y −2). |

**Sin cambios:** el ajuste por conteo sigue exigiendo un conteo ≥ 0 (lo contado nunca es negativo) y
es la forma de corregir un stock negativo. Las alertas incluyen las variantes negativas (las de
menor stock primero) y `stock:low` avisa igual al cruzar el mínimo.

**Pruebas — 14 archivos, 195 pruebas, todas pasan.** `movements.test.js` y `sockets/stock.test.js`
fijan `ALLOW_NEGATIVE_STOCK=false`, así la regla estricta sigue probada. `negative-stock.test.js`
(nuevo) prueba el modo por defecto: venta que deja −2, 6 ventas simultáneas sin pisarse, reposición y
ajuste desde negativo, alertas, variante negativa que no se puede quitar, producto con variantes
compensadas que no se puede eliminar, y edición de un producto en negativo.

**Verificado con el servidor real** (sin definir la variable): `settings` → `allowNegativeStock: true`;
vender 3 con stock 0 → 201 y stock −3; la alerta muestra −3.

**Pendiente en el frontend:** la venta rápida todavía bloquea en pantalla (deshabilita las variantes
sin stock y limita la cantidad al stock). Para que el cambio se note en la interfaz, el frontend debe
leer `GET /api/movements/settings` y quitar ese bloqueo cuando `allowNegativeStock` sea `true`.

---

## Incremento 4 — Catálogo público (semanas 7–8) · backend

- **Fecha:** 23 de diciembre de 2026 · **Rama:** `inc-4/catalog`
- **Entregable del plan:** módulo `catalog`, índices de búsqueda.
- El frontend lo hace otra sesión en la misma rama, con el contrato acordado antes de empezar.

### 1. Módulo `catalog` (público, solo lectura)

| Archivo | Qué hace |
|---|---|
| `catalog.schema.js` | Valida los filtros. Un parámetro vacío (`?maxPrice=`) es "sin filtro", no 0. |
| `catalog.service.js` | `list` y `getBySlug`. Solo productos activos; uno inactivo responde el mismo 404 que uno inexistente. |
| `catalog.controller.js`, `catalog.routes.js` | `GET /api/catalog` y `GET /api/catalog/:slug`, sin sesión. No tiene modelo propio: lee `products` y `categories`. |
| `utils/searchRegex.js` | Búsqueda sin tildes ni mayúsculas y por partes de palabra. |
| `utils/publicStock.js` | Stock visible para el público y "Últimas unidades". |

### 2. Decisiones

- **Nunca se expone costo, stockMin ni datos internos (Arquitectura §5.6).** La respuesta se arma
  campo por campo: un campo nuevo del modelo no se publica hasta agregarlo a propósito. Una prueba
  fija la lista exacta de campos.
- **"Últimas unidades"** (`lastUnits`) se calcula en el servidor (0 < stock ≤ stock mínimo) y se envía
  como sí/no. No es una etiqueta guardada.
- **Un faltante se ve como 0.** Como ahora se permite vender sin stock, el público no debe ver "−3".
  Se recorta por variante, así un faltante en rojo no le resta unidades al azul. `stock:updated` se
  envía por separado: valores reales al panel, recortados a los visitantes.
- **La búsqueda no usa el índice de texto** que ya tenía `products.name`: ese índice solo encuentra
  palabras completas y el buscador consulta mientras se escribe ("cuad" → "Cuaderno"). Se busca con
  expresiones regulares en nombre, descripción, SKU, variantes y categoría; todas las palabras deben
  coincidir. Para el tamaño de una papelería alcanza; con decenas de miles de productos convendría
  Atlas Search. Los símbolos se escapan, así que el texto del cliente nunca actúa como expresión.
- **Índices nuevos:** `active + categoryId + price` y `active + price`. Cubren los filtros de categoría
  y precio; una prueba verifica con `explain` que MongoDB los usa. La parte de texto no usa índice.
- **Orden español** ("Ábaco" va con la A) y desempate por `_id`, para que las páginas no repitan ni
  salten productos con el mismo nombre o precio.

### 3. Falla encontrada por las pruebas

Toda búsqueda con texto respondía 500: el motor de MongoDB (PCRE2) no admite la notación `\u0300`
que sí acepta JavaScript. Se usan los caracteres reales.

### 4. Pruebas — 15 archivos, 231 pruebas, todas pasan

`tests/catalog/catalog.test.js` (nuevo): campos públicos exactos, búsqueda, filtros solos y combinados,
parámetros vacíos e inválidos, orden, paginación, detalle, 404 y uso de índices. Se amplió
`sockets/stock.test.js` (el visitante ve 0 y el panel el faltante) y `negative-stock.test.js`.

### 5. Verificado con el servidor real

Con 6 lápices y mínimo 5: vender 2 → panel y visitante ven 4 y "últimas unidades"; vender 7 → el panel
ve −3 y el visitante 0. `?q=lapiz&minPrice=` encuentra "Lápiz HB" sin token.

### 6. A tener en cuenta

`GET /api/categories` es público y su `productCount` cuenta también los productos inactivos: no
coincide con el total del catálogo, por lo que el frontend no debe mostrarlo a los clientes.

---

## Incremento 5 — Cotizaciones (semana 9) · backend

- **Fecha:** 23 de diciembre de 2026 · **Rama:** `inc-5/quotations`
- **Entregable del plan:** `quotations`, estados, conversión a venta.
- El frontend lo hace otra sesión en la misma rama, con el contrato acordado antes de empezar.

### 1. Archivos

| Archivo | Qué hace |
|---|---|
| `quotations.schema.js` | Cliente (teléfono de 7 a 15 dígitos, guardado como lo escriban) e ítems (hasta 100). No acepta precio ni estado al crear. |
| `quotations.service.js` | Crear, editar, listar, estados y venta. |
| `quotations.counter.js` | Código correlativo `COT-000001`, atómico: nunca se repite, aunque puede haber saltos. |
| `quotations.controller.js`, `quotations.routes.js` | Endpoints para admin y vendedor. Sin DELETE: lo que no va se cancela. |
| `quotations.model.js` | Los ítems guardan también `sku` y `label` de la variante. Índice por `createdAt`. |
| `movements.service.js` | `applySale`: venta de varios ítems, todos o ninguno. |
| `utils/dateParam.js` | Filtro de fechas en hora de Ecuador, compartido con movimientos. |

### 2. Reglas

- **Precio acordado:** nombre y precio se copian al agregar el ítem. Al editar, lo que ya estaba
  conserva su precio y lo nuevo toma el actual.
- **Estados:** recibida → confirmada → vendida; cancelada desde recibida o confirmada. Las dos últimas
  son finales y no se editan. El historial guarda quién hizo cada cambio.
- **Vender descuenta todos los ítems o ninguno.** Si uno falla, se devuelve lo descontado, no queda
  ningún movimiento y la cotización sigue confirmada. Los avisos por socket salen solo al terminar bien.
- **Dos clics a la vez venden una sola vez:** primero se reserva el estado con una operación atómica.
- **Editar no pisa cambios ajenos:** si otra persona la modificó mientras tanto, 409 `QUOTATION_CHANGED`.
- **Stock insuficiente:** depende de `ALLOW_NEGATIVE_STOCK`. Con el valor actual (`true`) se vende igual
  y el stock queda negativo, por lo que la regla 4 de la arquitectura ("si un ítem no tiene stock, la
  cotización no cambia de estado") **solo se aplica con `false`**.

### 3. Diferencias con la arquitectura

- La referencia del movimiento es el **código** (`COT-000001`), no el `quotationId`: es igual de único y
  en el kárdex se puede leer.
- El **enlace de WhatsApp** (§4 lo asigna a este módulo) lo arma el frontend, que ya tiene
  `utils/whatsapp.js`. Así el mensaje se escribe en un solo lugar.

### 4. Límite conocido

La venta no usa transacciones de MongoDB, para funcionar también en una base local sin réplica. Los
errores se deshacen, pero si el servidor se apagara justo a mitad de una venta podría quedar la
cotización como vendida con parte del stock sin descontar. Se detecta comparando la cotización con sus
movimientos en el kárdex y se corrige con un ajuste.

### 5. Pruebas — 17 archivos, 276 pruebas, todas pasan

45 nuevas: creación y validación, códigos simultáneos, edición con precio acordado, choque de ediciones,
transiciones, venta completa, venta con un ítem sin stock, falla al guardar movimientos, cuatro clics a la
vez, dos cotizaciones por las mismas unidades, producto eliminado, búsqueda y modo con stock negativo.

### 6. Verificado con el servidor real (`ALLOW_NEGATIVE_STOCK=false`)

Cotización de 3 cuadernos y 5 lápices con 2 en stock: la venta se rechazó y no se descontó nada; al
editarla a 2 lápices y enviar 3 ventas a la vez respondió 200, 409 y 409, con 2 movimientos en total.

---

## Incremento 6 — Reportes (semana 10) · backend

- **Fecha:** 23 de diciembre de 2026 · **Rama:** `inc-6/reports` (creada sobre `inc-5/quotations`)
- **Entregable del plan:** `reports` con agregaciones de MongoDB, y corrección de errores. No quedaban
  errores conocidos por corregir en el backend.
- El frontend lo hace otra sesión en la misma rama.

### 1. Módulo `reports` (solo admin, solo lectura)

`reports.schema.js`, `reports.service.js`, `reports.controller.js` y `reports.routes.js`. No tiene modelo:
se calcula al momento desde productos, movimientos y cotizaciones, así nunca queda desactualizado.
Sin fechas se usan los últimos 30 días; los días son de Ecuador.

| Reporte | Cómo se calcula |
|---|---|
| `stock-minimo` | Los mismos datos que las alertas del panel, más la categoría y `missing` (mínimo − stock). |
| `mas-vendidos` | Suma las salidas del período por producto y variante. `coverageDays` = stock ÷ ventas por día. `rotation` = unidades vendidas ÷ stock promedio entre el inicio y el fin del período, reconstruido desde los movimientos. |
| `sin-movimiento` | Productos activos **con stock** que no se **vendieron** en el plazo. Reponer o contar no cuenta como venta. Los creados dentro del plazo no aparecen. Ordena por `value` (stock × costo), el dinero detenido. |
| `conversion` | Cotizaciones **creadas** en el período, aunque se vendieran después. `conversionRate` = vendidas ÷ total; `closedRate` = vendidas ÷ (vendidas + canceladas). Sin datos, las tasas son `null` y no 0. |

La rotación y los días de cobertura vienen del plan de titulación (reportes avanzados).

### 2. Límites

- *(Resuelto después: ver "Cada venta guarda su precio")* **No hay ingresos ni ganancias por producto.** Un movimiento no guarda el precio de venta, y usar el
  precio actual daría cifras falsas tras un cambio de precio. Para tenerlos hay que guardar el precio en
  cada salida; solo serviría desde ese momento en adelante.
- **La rotación es una aproximación:** promedia dos puntos (inicio y fin), no el stock de cada día.
- `perDay` divide para todos los días del período, aunque el producto sea más nuevo.

### 3. Pruebas — 18 archivos, 306 pruebas, todas pasan

30 nuevas, con ventas fechadas en el pasado: permisos, orden, período, hora de Ecuador, cobertura,
rotación con valores calculados a mano, productos que no deben aparecer, faltantes, tasas y casos vacíos.

### 4. Verificado con el servidor real

Con 8 lápices vendidos por cotización y 4 cuadernos en mostrador, los cuatro reportes devolvieron las
cifras esperadas (lápiz: stock 2, faltan 3, alcanza para 7 días; conversión 50 %).

---

## Cambio: cada venta guarda su precio

- **Fecha:** 23 de diciembre de 2026 · **Rama:** `feat/precio-venta` (creada sobre `inc-6/reports`)
- **Por qué:** sin el precio de cada venta no se podían reportar ingresos, y el dato no se puede
  recuperar después. Decisión del autor, antes de salir a producción.

| Archivo | Cambio |
|---|---|
| `movements.model.js` | Campo `price`: precio unitario de la salida. `null` en entradas, ajustes y ventas anteriores. |
| `movements.service.js` | Lo pone el servidor: en mostrador, el precio del producto en ese momento; en una cotización, el precio acordado. La API rechaza un precio enviado por quien vende. |
| `reports.service.js` | `mas-vendidos` agrega `revenue` y `unitsWithoutPrice`, por producto y en el resumen. |

- **Las ventas anteriores no se estiman** con el precio actual: se cuentan en `unitsWithoutPrice`, para
  avisar que el ingreso es parcial. Si ninguna venta tiene precio, `revenue` es `null` y no 0.
- La suma se hace en centavos enteros, para no arrastrar errores de decimales.
- `GET /api/movements` y el kárdex incluyen `price`.
- **No se guarda el costo**, así que todavía no se puede calcular la ganancia.

**Pruebas — 310, todas pasan** (4 nuevas): el precio no cambia al editar el producto, no se acepta un
precio del cliente, precio acordado en cotizaciones, e ingresos con ventas antiguas mezcladas.

**Verificado con el servidor real:** 4 cuadernos a $1, cambio de precio a $7 y 1 cuaderno más → $11.
