/**
 * /api/quotations — cotizaciones (admin y vendedor).
 *
 *   GET   /api/quotations              ?page, limit, status, q, from, to
 *   GET   /api/quotations/:id
 *   POST  /api/quotations              { customer, items }
 *   PATCH /api/quotations/:id          { customer?, items? } solo si sigue abierta
 *   PATCH /api/quotations/:id/status   { status }; "vendida" descuenta inventario
 *
 * No hay DELETE: una cotización que no va se cancela y queda en el historial.
 */
const { Router } = require('express');
const auth = require('../../middlewares/auth');
const requireRole = require('../../middlewares/requireRole');
const validate = require('../../middlewares/validate');
const { ROLES } = require('../../utils/roles');
const controller = require('./quotations.controller');
const { idParams, createQuotationBody, updateQuotationBody, statusBody, listQuotationsQuery } = require('./quotations.schema');

const router = Router();

router.use(auth, requireRole(ROLES.ADMIN, ROLES.VENDEDOR));

router.get('/', validate({ query: listQuotationsQuery }), controller.list);
router.get('/:id', validate({ params: idParams }), controller.getById);
router.post('/', validate({ body: createQuotationBody }), controller.create);
router.patch('/:id', validate({ params: idParams, body: updateQuotationBody }), controller.update);
router.patch('/:id/status', validate({ params: idParams, body: statusBody }), controller.changeStatus);

module.exports = router;
