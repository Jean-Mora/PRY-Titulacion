/**
 * Validación de entrada del módulo quotations.
 * El precio no se acepta: lo copia el servidor del producto.
 */
const { z } = require('zod');
const { objectId } = require('../users/users.schema');
const { paginationQuery } = require('../../utils/pagination');
const { dateParam } = require('../../utils/dateParam');
const { STATUSES } = require('./quotations.model');

const MAX_ITEMS = 100;
const MAX_QUANTITY = 100_000;

const customer = z
  .object({
    name: z.string().trim().min(2, { error: 'El nombre del cliente debe tener al menos 2 caracteres' }).max(80),
    // Se guarda como lo escriban ("099 123 4567", "+593 99…"); solo se cuentan los dígitos.
    phone: z
      .string()
      .trim()
      .max(20, { error: 'El teléfono admite hasta 20 caracteres' })
      .regex(/^\+?[\d\s().-]+$/, { error: 'El teléfono solo admite números, espacios, guiones y paréntesis' })
      .refine((v) => /^\d{7,15}$/.test(v.replace(/\D/g, '')), { error: 'El teléfono debe tener entre 7 y 15 dígitos' }),
  })
  .strict();

const items = z
  .array(
    z
      .object({
        productId: objectId,
        variantId: objectId,
        quantity: z.coerce
          .number({ error: 'La cantidad debe ser un número' })
          .int({ error: 'La cantidad debe ser un número entero' })
          .min(1, { error: 'La cantidad debe ser al menos 1' })
          .max(MAX_QUANTITY, { error: `La cantidad máxima es ${MAX_QUANTITY}` }),
      })
      .strict(),
  )
  .min(1, { error: 'La cotización necesita al menos un producto' })
  .max(MAX_ITEMS, { error: `Máximo ${MAX_ITEMS} productos por cotización` });

const status = z.enum(STATUSES, { error: `El estado debe ser ${STATUSES.join(', ')}` });

const idParams = z.object({ id: objectId });
const createQuotationBody = z.object({ customer, items }).strict();
const updateQuotationBody = z
  .object({ customer: customer.optional(), items: items.optional() })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { error: 'Envía al menos un campo para actualizar' });
const statusBody = z.object({ status }).strict();

const listQuotationsQuery = z
  .object({
    ...paginationQuery,
    status: status.optional(),
    q: z.string().trim().max(80).optional(),
    from: dateParam(false).optional(),
    to: dateParam(true).optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { error: 'La fecha "desde" es posterior a "hasta"', path: ['from'] });

module.exports = { idParams, createQuotationBody, updateQuotationBody, statusBody, listQuotationsQuery };
