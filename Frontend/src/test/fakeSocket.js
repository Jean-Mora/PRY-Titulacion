/**
 * Socket.io falso para las pruebas: nunca abre red. Las pruebas simulan lo que
 * manda el servidor con serverEmit('stock:updated', {...}).
 * setup.js reemplaza src/api/socket.js por este módulo en todas las pruebas.
 */
const handlers = new Map();

export const fakeSocket = {
  connected: true,
  on(event, handler) {
    if (!handlers.has(event)) handlers.set(event, new Set());
    handlers.get(event).add(handler);
    return this;
  },
  off(event, handler) {
    handlers.get(event)?.delete(handler);
    return this;
  },
  disconnect() {
    return this;
  },
  connect() {
    return this;
  },
};

/** Simula un evento enviado por el servidor. */
export function serverEmit(event, payload) {
  for (const handler of handlers.get(event) ?? []) handler(payload);
}

export function resetFakeSocket() {
  handlers.clear();
  fakeSocket.connected = true;
}

export const getSocket = () => fakeSocket;
export const reconnectSocket = () => {};
export const resetSocketForTests = resetFakeSocket;
