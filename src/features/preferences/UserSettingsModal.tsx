import { Modal } from '../../shared/ui/Modal';
import type { ThemePreference } from './userPreferencesStore';

export interface UserSettingsModalProps {
  isOpen: boolean;
  userName: string;
  themePreference: ThemePreference;
  onChangeTheme: (theme: ThemePreference) => void;
  onClose: () => void;
}

const THEME_OPTIONS: ReadonlyArray<{
  value: ThemePreference;
  label: string;
  description: string;
}> = [
  {
    value: 'system',
    label: 'Sistema',
    description: 'Sigue automáticamente el tema de este dispositivo.',
  },
  {
    value: 'light',
    label: 'Claro',
    description: 'Usa siempre la paleta clara en este dispositivo.',
  },
  {
    value: 'dark',
    label: 'Oscuro',
    description: 'Usa siempre la paleta oscura para reducir el brillo.',
  },
];

export function UserSettingsModal({
  isOpen,
  userName,
  themePreference,
  onChangeTheme,
  onClose,
}: UserSettingsModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      title={`Ajustes de ${userName}`}
      onClose={onClose}
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4">
        <div>
          <h3
            id="user-settings-theme-heading"
            className="text-sm font-semibold text-slate-900 dark:text-slate-100"
          >
            Apariencia
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Esta preferencia se guarda solo en este dispositivo para {userName}.
          </p>

          <div
            role="radiogroup"
            aria-labelledby="user-settings-theme-heading"
            className="mt-3 grid gap-2"
          >
            {THEME_OPTIONS.map((option) => {
              const selected = themePreference === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onChangeTheme(option.value)}
                  className={
                    selected
                      ? 'flex items-start justify-between gap-3 rounded-xl border-2 border-teal-600 bg-teal-50/80 px-3.5 py-3 text-left transition dark:border-teal-400 dark:bg-teal-950/50'
                      : 'flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3 text-left transition hover:border-teal-400 hover:bg-white dark:border-slate-700 dark:bg-slate-800/60 dark:hover:border-teal-500 dark:hover:bg-slate-800'
                  }
                >
                  <span className="min-w-0">
                    <span
                      className={
                        selected
                          ? 'block text-sm font-semibold text-teal-900 dark:text-teal-200'
                          : 'block text-sm font-medium text-slate-900 dark:text-slate-100'
                      }
                    >
                      {option.label}
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-600 dark:text-slate-400">
                      {option.description}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={
                      selected
                        ? 'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-teal-700 bg-teal-700 dark:border-teal-400 dark:bg-teal-400'
                        : 'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-slate-300 dark:border-slate-600'
                    }
                  >
                    {selected && (
                      <span className="h-2 w-2 rounded-full bg-white dark:bg-slate-950" />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </Modal>
  );
}
