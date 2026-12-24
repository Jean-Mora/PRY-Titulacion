/**
 * Tiempo real del inventario (Socket.io).
 *
 *   stock:updated  → a todos (catálogo público y pantalla de venta)
 *                    { productId, variantId, stock, productStock, lastUnits, productLastUnits }
 *                    El panel recibe el stock real (puede ser negativo); los
 *                    visitantes, el público: nunca menor que 0.
 *   stock:low      → solo a la sala "staff" (panel), cuando una variante
 *                    cruza hacia abajo su stock mínimo
 *                    { productId, variantId, sku, name, label, stock, stockMin }
 *
 * El socket solo emite desde el servidor: no se registran manejadores para
 * eventos que envíe el cliente. Los usuarios del panel entran a "staff"
 * enviando su JWT al conectar:  io({ auth: { token } }). Los visitantes del
 * catálogo se conectan sin token.
 *
 * El token se revisa en el handshake (io.use), ANTES de que la conexión
 * quede abierta: cuando el cliente recibe "connect" ya está en la sala, así
 * no se pierde un aviso que llegue justo después de conectar. Un token
 * inválido no rechaza la conexión: queda como visitante.
 */
const { verifyToken } = require('../utils/jwt');
const User = require('../modules/users/users.model');
const logger = require('../utils/logger');

const STAFF_ROOM = 'staff';
let io = null;

async function identify(socket, next) {
  const token = socket.handshake.auth?.token;
  if (token) {
    try {
      const { sub } = verifyToken(token);
      const user = await User.findById(sub).select('active role').lean();
      if (user?.active) socket.data.user = { id: sub, role: user.role };
    } catch {
      // Token inválido o vencido: visitante, sin sala staff.
    }
  }
  next();
}

function initStockSocket(server) {
  io = server;
  io.use(identify);
  io.on('connection', (socket) => {
    if (socket.data.user) socket.join(STAFF_ROOM);
    logger.info(`socket conectado ${socket.id}${socket.data.user ? ' (staff)' : ''}`);
  });
  return io;
}

/** @param {{ staff: object, visitors: object }} payloads El mismo cambio visto por cada público. */
function emitStockUpdated({ staff, visitors }) {
  io?.to(STAFF_ROOM).emit('stock:updated', staff);
  io?.except(STAFF_ROOM).emit('stock:updated', visitors);
}

function emitStockLow(payload) {
  io?.to(STAFF_ROOM).emit('stock:low', payload);
}

module.exports = { initStockSocket, emitStockUpdated, emitStockLow, STAFF_ROOM };
