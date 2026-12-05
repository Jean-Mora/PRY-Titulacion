/**
 * Controlador de productos.
 */
const AppError = require('../../utils/AppError');
const productsService = require('./products.service');
const { importCsv } = require('./products.import');

async function list(req, res) {
  res.json(await productsService.list(req.validated.query));
}

async function getById(req, res) {
  res.json({ product: await productsService.getById(req.validated.params.id) });
}

async function create(req, res) {
  res.status(201).json({ product: await productsService.create(req.validated.body) });
}

async function update(req, res) {
  res.json({ product: await productsService.update(req.validated.params.id, req.validated.body) });
}

async function remove(req, res) {
  await productsService.remove(req.validated.params.id);
  res.status(204).end();
}

async function uploadImage(req, res) {
  if (!req.file) throw AppError.badRequest('Adjunta la imagen en el campo "image".', undefined, 'FILE_REQUIRED');
  res.json({ product: await productsService.setImage(req.validated.params.id, req.file.buffer) });
}

async function removeImage(req, res) {
  res.json({ product: await productsService.removeImage(req.validated.params.id) });
}

async function importProducts(req, res) {
  if (!req.file) throw AppError.badRequest('Adjunta el archivo CSV en el campo "file".', undefined, 'FILE_REQUIRED');
  const { dryRun } = req.validated.query;
  const report = await importCsv(req.file.buffer, { dryRun });
  res.status(dryRun || report.created === 0 ? 200 : 201).json(report);
}

module.exports = { list, getById, create, update, remove, uploadImage, removeImage, importProducts };
