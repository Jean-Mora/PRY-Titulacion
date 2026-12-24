import { formatUSD } from './format.js';

/** Número de la papelería (internacional, sin "+"), p. ej. 593991234567. Público: va en el enlace. */
export const STORE_WHATSAPP = (import.meta.env.VITE_WHATSAPP_NUMBER || '').replace(/\D/g, '');

/**
 * Enlace wa.me con el mensaje ya escrito.
 * Sin número abre WhatsApp para elegir a quién enviarlo (sirve para compartir).
 */
export function whatsappLink(text, number = STORE_WHATSAPP) {
  const base = number ? `https://wa.me/${number}` : 'https://wa.me/';
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

/** Mensaje para consultar un producto a la papelería (Arquitectura §5: "Consultar por WhatsApp"). */
export function productInquiryText(product, variant, url) {
  const name = variant && variant.label && variant.label !== 'Única' ? `${product.name} (${variant.label})` : product.name;
  const sku = variant?.sku ?? product.sku;
  return [
    'Hola, Papelería Jean-Fabri. Quisiera consultar por:',
    `• ${name}${sku ? ` — SKU ${sku}` : ''} — ${formatUSD(product.price)}`,
    '¿Está disponible?',
    url ? `Lo vi aquí: ${url}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

/** Mensaje para compartir un producto con otra persona. */
export function productShareText(product, url) {
  return `Mira esto en Papelería Jean-Fabri: ${product.name} a ${formatUSD(product.price)}. ${url}`;
}
