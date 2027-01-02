export interface MobileFabProps {
  label: string;
  onClick: () => void;
}

export function MobileFab({ label, onClick }: MobileFabProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="fixed right-4 bottom-5 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-teal-700 text-2xl leading-none font-bold text-white shadow-lg transition hover:bg-teal-800 active:scale-95 dark:bg-teal-600 dark:hover:bg-teal-500 sm:hidden"
    >
      <span aria-hidden="true">+</span>
    </button>
  );
}
