import { formatAppVersion } from '../../shared/changelog/appVersion';

export interface AppVersionCardProps {
  version: string;
  changelogUrl: string;
}

export function AppVersionCard({
  version,
  changelogUrl,
}: AppVersionCardProps) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Acerca de HuchApp
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Consulta las novedades, mejoras y correcciones publicadas en cada versión.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800 dark:bg-teal-950/70 dark:text-teal-200">
            {formatAppVersion(version)}
          </span>
          <a
            href={changelogUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-teal-600 hover:text-teal-800 dark:border-slate-700 dark:text-slate-200 dark:hover:border-teal-400 dark:hover:text-teal-300"
          >
            Ver historial de cambios
          </a>
        </div>
      </div>
    </section>
  );
}
