/**
 * Controlador de movimientos de inventario.
 */
const movementsService = require('./movements.service');

async function create(req, res) {
  res.status(201).json(await movementsService.register(req.validated.body, req.user));
}

async function list(req, res) {
  res.json(await movementsService.list(req.validated.query));
}

async function kardex(req, res) {
  res.json(await movementsService.kardex(req.validated.params.id, req.validated.query));
}

async function alerts(_req, res) {
  res.json({ items: await movementsService.lowStock() });
}

function settings(_req, res) {
  res.json(movementsService.settings());
}

module.exports = { create, list, kardex, alerts, settings };
