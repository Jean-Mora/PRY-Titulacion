/**
 * /api/catalog — catálogo público (sin sesión, solo lectura).
 *
 *   GET /api/catalog         ?q, category, minPrice, maxPrice, tag, available, sort, page, limit
 *   GET /api/catalog/:slug   detalle con variantes
 *
 * El módulo no tiene modelo propio: lee products y categories.
 */
const { Router } = require('express');
const validate = require('../../middlewares/validate');
const controller = require('./catalog.controller');
const { listCatalogQuery, slugParams } = require('./catalog.schema');

const router = Router();

router.get('/', validate({ query: listCatalogQuery }), controller.list);
router.get('/:slug', validate({ params: slugParams }), controller.getBySlug);

module.exports = router;
