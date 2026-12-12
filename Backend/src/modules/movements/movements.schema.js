/**
 * Validación de entrada del módulo movements.
 *
 * El motivo (reason) no se envía: lo deduce el servidor a partir del tipo
 * (entrada → compra, salida → venta, ajuste → conteo). El motivo
 * "cotizacion" solo lo usa el módulo de cotizaciones (incremento 5).
 */
const { z } = require('zod');
const { objectId } = require('../users/users.schema');
const { paginationQuery } = require('../../utils/pagination');
const { TYPES } = require('./movements.model');

const MAX_QUANTITY = 100_000;

const quantity = z.coerce
  .number({ error: 'La cantidad debe ser un número' })
  .int({ error: 'La cantidad debe ser un número entero' })
  .min(1, { error: 'La cantidad debe ser al menos 1' })
  .max(MAX_QUANTITY, { error: `La cantidad máxima por movimiento es ${MAX_QUANTITY}` });

const base = {
  productId: objectId,
  variantId: objectId,
  reference: z.string().trim().max(120, { error: 'La referencia admite hasta 120 caracteres' }).optional(),
};

const createMovementBody = z.discriminatedUnion(
  'type',
  [
    z.object({ type: z.literal('entrada'), quantity, ...base }).strict(),
    z.object({ type: z.literal('salida'), quantity, ...base }).strict(),
    z
      .object({
        type: z.literal('ajuste'),
        // Lo que se contó físicamente; el servidor calcula la diferencia.
        countedStock: z.coerce
          .number({ error: 'El conteo debe ser un número' })
          .int({ error: 'El conteo debe ser un número entero' })
          .min(0, { error: 'El conteo no puede ser negativo' })
          .max(MAX_QUANTITY),
        ...base,
      })
      .strict(),
  ],
  { error: 'El tipo debe ser entrada, salida o ajuste' },
);

/** Ecuador continental: UTC-5 todo el año (sin horario de verano). */
const LOCAL_OFFSET = '-05:00';
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Fecha de un filtro. "YYYY-MM-DD" se toma en hora de Ecuador: `from` desde
 * las 00:00 y `to` hasta las 23:59:59.999 de ese día. También acepta ISO completo.
 */
const dateParam = (endOfDay) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      const iso = DATE_ONLY.test(v) ? `${v}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}${LOCAL_OFFSET}` : v;
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) {
        ctx.addIssue({ code: 'custom', message: 'Fecha inválida (usa AAAA-MM-DD)' });
        return z.NEVER;
      }
      return date;
    });

const listMovementsQuery = z
  .object({
    ...paginationQuery,
    from: dateParam(false).optional(),
    to: dateParam(true).optional(),
    type: z.enum(TYPES, { error: 'El tipo debe ser entrada, salida o ajuste' }).optional(),
    productId: objectId.optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { error: 'La fecha "desde" es posterior a "hasta"', path: ['from'] });

const kardexQuery = z.object({
  ...paginationQuery,
  limit: z.coerce.number().int().min(1).max(100).default(50),
  variantId: objectId.optional(),
});

module.exports = { createMovementBody, listMovementsQuery, kardexQuery, MAX_QUANTITY };
