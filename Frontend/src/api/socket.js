import { io } from 'socket.io-client';
import { API_BASE_URL, getToken, onTokenChange } from './http.js';

/**
 * Conexión única de Socket.io para toda la app (Arquitectura §3).
 *
 * - Se abre la primera vez que una pantalla la necesita (useStockLive), no al
 *   cargar la página: quien no usa tiempo real no abre la conexión.
 * - Va al mismo servidor que la API: en desarrollo, Vite reenvía /socket.io;
 *   en producción, CloudFront.
 * - Se carga aparte (import en los hooks del panel), así AuthContext no arrastra
 *   socket.io-client al archivo principal del catálogo.
 * - auth es una función: en cada (re)conexión envía el token VIGENTE. Con token
 *   el backend la mete en la sala "staff" (recibe stock:low); sin token, solo
 *   recibe stock:updated, como un visitante del catálogo.
 * - El cliente nunca emite cambios de stock por aquí: solo escucha.
 */
let socket = null;

export function getSocket() {
  if (!socket) {
    socket = io(API_BASE_URL || undefined, {
      path: '/socket.io',
      auth: (cb) => cb(getToken() ? { token: getToken() } : {}),
      // Reintenta solo, con espera creciente, si se cae la red o el servidor.
      reconnectionDelayMax: 10_000,
    });
    // Al iniciar o cerrar sesión (o vencer el token) se reconecta para entrar o salir de "staff".
    onTokenChange(reconnectSocket);
  }
  return socket;
}

/** Vuelve a conectar para que el servidor vea el token nuevo (al iniciar o cerrar sesión). */
export function reconnectSocket() {
  if (!socket) return;
  socket.disconnect();
  socket.connect();
}

/** Solo para pruebas: olvida la conexión actual. */
export function resetSocketForTests() {
  socket?.disconnect();
  socket = null;
}
