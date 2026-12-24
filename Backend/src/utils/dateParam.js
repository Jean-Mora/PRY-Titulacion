/**
 * Fecha de un filtro (?from=&to=). "AAAA-MM-DD" se toma en hora de Ecuador:
 * `from` desde las 00:00 y `to` hasta las 23:59:59.999 de ese día. También
 * acepta ISO completo.
 */
const { z } = require('zod');

/** Ecuador continental: UTC-5 todo el año (sin horario de verano). */
const LOCAL_OFFSET = '-05:00';
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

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

module.exports = { dateParam };
