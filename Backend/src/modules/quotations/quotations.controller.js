/**
 * Controlador de cotizaciones.
 */
const quotationsService = require('./quotations.service');

async function list(req, res) {
  res.json(await quotationsService.list(req.validated.query));
}

async function getById(req, res) {
  res.json({ quotation: await quotationsService.getById(req.validated.params.id) });
}

async function create(req, res) {
  res.status(201).json({ quotation: await quotationsService.create(req.validated.body, req.user.id) });
}

async function update(req, res) {
  res.json({ quotation: await quotationsService.update(req.validated.params.id, req.validated.body) });
}

async function changeStatus(req, res) {
  res.json({ quotation: await quotationsService.changeStatus(req.validated.params.id, req.validated.body.status, req.user.id) });
}

module.exports = { list, getById, create, update, changeStatus };
