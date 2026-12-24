/**
 * Controlador de reportes.
 */
const reportsService = require('./reports.service');

const report = (build) => async (req, res) => {
  res.json(await build(req.validated.query));
};

module.exports = {
  lowStock: report(reportsService.lowStock),
  bestSellers: report(reportsService.bestSellers),
  noSales: report(reportsService.noSales),
  conversion: report(reportsService.conversion),
};
