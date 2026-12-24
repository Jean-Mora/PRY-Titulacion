/**
 * Controlador del catálogo público.
 */
const catalogService = require('./catalog.service');

async function list(req, res) {
  res.json(await catalogService.list(req.validated.query));
}

async function getBySlug(req, res) {
  res.json({ product: await catalogService.getBySlug(req.validated.params.slug) });
}

module.exports = { list, getBySlug };
