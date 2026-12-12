/**
 * /api/products — listado interno (con costo y stock) y gestión.
 *
 *   GET    /api/products        Admin, vendedor (?page, limit, q, categoryId, active)
 *   GET    /api/products/:id    Admin, vendedor
 *   POST   /api/products        Admin
 *   PATCH  /api/products/:id    Admin (variantes: ver products.service)
 *   DELETE /api/products/:id    Admin (409 si tiene movimientos o stock)
 *   POST   /api/products/import?dryRun=true|false   Admin, multipart campo "file" (CSV)
 *   POST   /api/products/:id/image                  Admin, multipart campo "image" (JPG/PNG/WebP, 5 MB)
 *   DELETE /api/products/:id/image                  Admin, quita la imagen
 *   GET    /api/products/alerts                     Admin, vendedor: variantes en o bajo el stock mínimo
 *   GET    /api/products/:id/kardex                 Admin, vendedor (?variantId, page, limit): historial
 */
const { Router } = require('express');
const auth = require('../../middlewares/auth');
const requireRole = require('../../middlewares/requireRole');
const validate = require('../../middlewares/validate');
const { uploadImage, uploadCsv } = require('../../middlewares/upload');
const { ROLES } = require('../../utils/roles');
const controller = require('./products.controller');
const movements = require('../movements/movements.controller');
const { kardexQuery } = require('../movements/movements.schema');
const { idParams, createProductBody, updateProductBody, listProductsQuery, importQuery } = require('./products.schema');

const router = Router();
const staff = requireRole(ROLES.ADMIN, ROLES.VENDEDOR);
const adminOnly = requireRole(ROLES.ADMIN);

router.use(auth);

router.post('/import', adminOnly, uploadCsv, validate({ query: importQuery }), controller.importProducts);
// Antes de "/:id", para que "alerts" no se lea como un id.
router.get('/alerts', staff, movements.alerts);
router.get('/:id/kardex', staff, validate({ params: idParams, query: kardexQuery }), movements.kardex);
router.get('/', staff, validate({ query: listProductsQuery }), controller.list);
router.get('/:id', staff, validate({ params: idParams }), controller.getById);
router.post('/', adminOnly, validate({ body: createProductBody }), controller.create);
router.patch('/:id', adminOnly, validate({ params: idParams, body: updateProductBody }), controller.update);
router.delete('/:id', adminOnly, validate({ params: idParams }), controller.remove);
router.post('/:id/image', adminOnly, validate({ params: idParams }), uploadImage, controller.uploadImage);
router.delete('/:id/image', adminOnly, validate({ params: idParams }), controller.removeImage);

module.exports = router;
