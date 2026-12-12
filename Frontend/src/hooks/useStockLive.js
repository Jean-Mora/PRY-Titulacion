import { useEffect, useRef, useState } from 'react';
import { getSocket } from '../api/socket.js';

/**
 * Stock en vivo (Arquitectura §6).
 *
 *   useStockLive({ onUpdate, onLow })
 *
 * - onUpdate({ productId, variantId, stock }) por cada evento stock:updated.
 *   La pantalla reemplaza el stock de la variante afectada en la lista que ya
 *   tiene (ver applyStockUpdate), sin volver a pedir todo.
 * - onLow({ productId, variantId, name, stock, stockMin, ... }) por cada
 *   stock:low (solo llega con sesión: sala "staff").
 *
 * Devuelve { connected } para mostrar si el tiempo real está activo.
 * Los handlers pueden cambiar en cada render: se guardan en refs para no
 * volver a suscribirse.
 */
export function useStockLive({ onUpdate, onLow } = {}) {
  const updateRef = useRef(onUpdate);
  const lowRef = useRef(onLow);
  updateRef.current = onUpdate;
  lowRef.current = onLow;

  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const socket = getSocket();
    const handleUpdate = (payload) => updateRef.current?.(payload);
    const handleLow = (payload) => lowRef.current?.(payload);
    const handleConnect = () => setConnected(true);
    const handleDisconnect = () => setConnected(false);

    setConnected(socket.connected);
    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('stock:updated', handleUpdate);
    socket.on('stock:low', handleLow);
    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('stock:updated', handleUpdate);
      socket.off('stock:low', handleLow);
    };
  }, []);

  return { connected };
}

/**
 * Aplica un evento stock:updated a un producto (con variants y stock total).
 * Si el evento no es de ese producto, lo devuelve igual (misma referencia).
 */
export function applyStockUpdate(product, { productId, variantId, stock, productStock }) {
  if (!product || String(product._id) !== String(productId)) return product;
  const variants = (product.variants ?? []).map((v) => (String(v._id) === String(variantId) ? { ...v, stock } : v));
  // productStock lo manda el backend; si falta, se recalcula con las variantes conocidas.
  const total = productStock ?? variants.reduce((sum, v) => sum + (v.stock || 0), 0);
  return { ...product, variants, stock: total };
}
