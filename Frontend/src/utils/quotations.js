import { formatUSD } from './format.js';

/** Estados de la cotización y su flujo (Arquitectura §5: Recibida → Confirmada → Vendida / Cancelada). */
export const STATUS = {
  recibida: { label: 'Recibida', tone: 'brand' },
  confirmada: { label: 'Confirmada', tone: 'warning' },
  vendida: { label: 'Vendida', tone: 'success' },
  cancelada: { label: 'Cancelada', tone: 'neutral' },
};

export const TRANSITIONS = {
  recibida: ['confirmada', 'cancelada'],
  confirmada: ['vendida', 'cancelada'],
  vendida: [],
  cancelada: [],
};

export const isFinal = (status) => TRANSITIONS[status]?.length === 0;

/** Total en centavos para no arrastrar errores de coma flotante (0.1 + 0.2). */
export function quotationTotal(items) {
  const cents = items.reduce((sum, i) => sum + Math.round(Number(i.price) * 100) * (Number(i.quantity) || 0), 0);
  return cents / 100;
}

/**
 * Teléfono para wa.me (internacional, sin "+"). Ecuador por defecto:
 * "099 123 4567" → "593991234567"; "+593 99…" → "59399…"; ya internacional → igual.
 * Devuelve '' si no parece un número válido.
 */
export function toWhatsAppNumber(phone) {
  const digits = String(phone ?? '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('593') && digits.length >= 11) return digits;
  if (digits.startsWith('0') && digits.length === 10) return `593${digits.slice(1)}`;
  if (digits.length === 9 && digits.startsWith('9')) return `593${digits}`;
  return digits.length >= 10 ? digits : '';
}

/** Texto del ítem: "Esferográfico BIC · Azul". */
export function itemName(item) {
  return item.label && item.label !== 'Única' ? `${item.name} · ${item.label}` : item.name;
}

/** Mensaje de la cotización para enviar al cliente por WhatsApp. */
export function quotationMessage(q) {
  const lines = q.items.map((i) => `• ${i.quantity} × ${itemName(i)} — ${formatUSD(i.price)} c/u = ${formatUSD(Math.round(i.price * 100) * i.quantity / 100)}`);
  return [
    `Hola ${q.customer.name.split(' ')[0]}, te saluda Papelería Jean-Fabri.`,
    `Tu cotización ${q.code}:`,
    ...lines,
    `Total: ${formatUSD(q.total ?? quotationTotal(q.items))}`,
    'Precios sujetos a disponibilidad. ¿Te la confirmamos?',
  ].join('\n');
}
