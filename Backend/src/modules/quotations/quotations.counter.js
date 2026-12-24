/**
 * Número correlativo de las cotizaciones (colección counters).
 *
 * $inc es atómico: dos cotizaciones creadas a la vez nunca reciben el mismo
 * código. Si la creación falla después de pedir el número, ese número se
 * pierde: puede haber saltos, pero nunca repetidos.
 */
const { Schema, model } = require('mongoose');

const Counter = model('Counter', new Schema({ _id: String, seq: { type: Number, default: 0 } }, { versionKey: false }));

const DUPLICATE_KEY = 11000;
const next = () => Counter.findOneAndUpdate({ _id: 'quotations' }, { $inc: { seq: 1 } }, { new: true, upsert: true }).lean();

/** "COT-000001", "COT-000002"… */
async function nextCode() {
  let counter;
  try {
    counter = await next();
  } catch (err) {
    // Solo la primera vez: dos peticiones simultáneas intentan crear el contador.
    if (err.code !== DUPLICATE_KEY) throw err;
    counter = await next();
  }
  return `COT-${String(counter.seq).padStart(6, '0')}`;
}

module.exports = { nextCode };
