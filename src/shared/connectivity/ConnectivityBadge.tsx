import { useOnlineStatus } from './useOnlineStatus';

export function ConnectivityBadge() {
  const isOnline = useOnlineStatus();

  return (
    <span
      role="status"
      aria-live="polite"
      className={
        isOnline
          ? 'inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200 sm:gap-2 sm:px-3'
          : 'inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-900 dark:bg-amber-950/70 dark:text-amber-200 sm:gap-2 sm:px-3'
      }
    >
      <span
        aria-hidden="true"
        className={
          isOnline
            ? 'h-2 w-2 rounded-full bg-emerald-500 dark:bg-emerald-400'
            : 'h-2 w-2 rounded-full bg-amber-500 dark:bg-amber-400'
        }
      />
      {isOnline ? 'En línea' : 'Sin conexión'}
    </span>
  );
}
