/**
 * Validación de los filtros de reportes. Un parámetro vacío (?from=) cuenta
 * como no enviado.
 */
const { z } = require('zod');
const { objectId } = require('../users/users.schema');
const { dateParam } = require('../../utils/dateParam');

const optional = (schema) => z.preprocess((v) => (v === '' ? undefined : v), schema.optional());

const DAY = 24 * 60 * 60 * 1000;
const DEFAULT_DAYS = 30;
const ECUADOR_OFFSET = 5 * 60 * 60 * 1000;

/** 00:00 de Ecuador del día en que cae `date`. */
function startOfDay(date) {
  const local = new Date(date.getTime() - ECUADOR_OFFSET);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + ECUADOR_OFFSET);
}

/** Fecha de la respuesta: "AAAA-MM-DD" en hora de Ecuador. */
const toDay = (date) => new Date(date.getTime() - ECUADOR_OFFSET).toISOString().slice(0, 10);

const period = { from: optional(dateParam(false)), to: optional(dateParam(true)) };

/** Sin fechas: los últimos 30 días, incluido el de hoy. */
function withDefaults(q) {
  const to = q.to ?? new Date();
  const from = q.from ?? new Date(startOfDay(to).getTime() - (DEFAULT_DAYS - 1) * DAY);
  return { ...q, from, to };
}

const validPeriod = [(q) => q.from <= q.to, { error: 'La fecha "desde" es posterior a "hasta"', path: ['from'] }];

const lowStockQuery = z.object({ categoryId: optional(objectId) });

const bestSellersQuery = z
  .object({ ...period, categoryId: optional(objectId), limit: optional(z.coerce.number().int().min(1).max(100)) })
  .transform((q) => withDefaults({ ...q, limit: q.limit ?? 10 }))
  .refine(...validPeriod);

const noSalesQuery = z
  .object({
    categoryId: optional(objectId),
    days: optional(
      z.coerce
        .number({ error: 'Los días deben ser un número' })
        .int({ error: 'Los días deben ser un número entero' })
        .min(1, { error: 'El mínimo es 1 día' })
        .max(365, { error: 'El máximo es 365 días' }),
    ),
  })
  .transform((q) => ({ ...q, days: q.days ?? DEFAULT_DAYS }));

const conversionQuery = z.object(period).transform(withDefaults).refine(...validPeriod);

module.exports = { lowStockQuery, bestSellersQuery, noSalesQuery, conversionQuery, toDay, DAY };
