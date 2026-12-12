/** Indica si el stock en vivo (Socket.io) está conectado. Texto + punto: el color no es la única señal. */
export default function LiveIndicator({ connected }) {
  return (
    <span
      role="status"
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${
        connected
          ? 'bg-green-50 text-green-800 ring-green-200 dark:bg-green-950/60 dark:text-green-300 dark:ring-green-900'
          : 'bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700'
      }`}
    >
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${connected ? 'animate-pulse bg-green-500' : 'bg-slate-400'}`} />
      {connected ? 'Stock en vivo' : 'Sin conexión en vivo'}
    </span>
  );
}
