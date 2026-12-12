/**
 * /api/movements — inventario.
 *
 *   POST /api/movements   Admin: entrada, salida, ajuste · Vendedor: solo salida (venta)
 *   GET  /api/movements   Admin (?page, limit, from, to, type, productId)
 *   GET  /api/movements/settings   Admin, vendedor → { allowNegativeStock }
 *
 * El kárdex (GET /api/products/:id/kardex) y las alertas
 * (GET /api/products/alerts) se montan en products.routes.js.
 */
const { Router } = require('express');
const auth = require('../../middlewares/auth');
const requireRole = require('../../middlewares/requireRole');
const validate = require('../../middlewares/validate');
const { ROLES } = require('../../utils/roles');
const controller = require('./movements.controller');
const { createMovementBody, listMovementsQuery } = require('./movements.schema');

const router = Router();

router.use(auth);

router.post('/', requireRole(ROLES.ADMIN, ROLES.VENDEDOR), validate({ body: createMovementBody }), controller.create);
router.get('/', requireRole(ROLES.ADMIN), validate({ query: listMovementsQuery }), controller.list);
router.get('/settings', requireRole(ROLES.ADMIN, ROLES.VENDEDOR), controller.settings);

module.exports = router;
