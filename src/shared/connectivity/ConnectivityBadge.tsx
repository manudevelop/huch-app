import { useOnlineStatus } from './useOnlineStatus';

export function ConnectivityBadge() {
  const isOnline = useOnlineStatus();

  return (
    <span
      role="status"
      aria-live="polite"
      className={
        isOnline
          ? 'inline-flex items-center gap-2 rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-800'
          : 'inline-flex items-center gap-2 rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-900'
      }
    >
      <span
        aria-hidden="true"
        className={
          isOnline
            ? 'h-2 w-2 rounded-full bg-emerald-500'
            : 'h-2 w-2 rounded-full bg-amber-500'
        }
      />
      {isOnline ? 'En línea' : 'Sin conexión'}
    </span>
  );
}
