/**
 * /api/reports — reportes. Solo admin.
 *
 *   GET /api/reports/stock-minimo     ?categoryId
 *   GET /api/reports/mas-vendidos     ?from, to, categoryId, limit
 *   GET /api/reports/sin-movimiento   ?days, categoryId
 *   GET /api/reports/conversion       ?from, to
 *
 * El módulo no tiene modelo propio: lee products, movements y quotations.
 */
const { Router } = require('express');
const auth = require('../../middlewares/auth');
const requireRole = require('../../middlewares/requireRole');
const validate = require('../../middlewares/validate');
const { ROLES } = require('../../utils/roles');
const controller = require('./reports.controller');
const { lowStockQuery, bestSellersQuery, noSalesQuery, conversionQuery } = require('./reports.schema');

const router = Router();

router.use(auth, requireRole(ROLES.ADMIN));

router.get('/stock-minimo', validate({ query: lowStockQuery }), controller.lowStock);
router.get('/mas-vendidos', validate({ query: bestSellersQuery }), controller.bestSellers);
router.get('/sin-movimiento', validate({ query: noSalesQuery }), controller.noSales);
router.get('/conversion', validate({ query: conversionQuery }), controller.conversion);

module.exports = router;
