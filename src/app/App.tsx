import { ConnectivityBadge } from '../shared/connectivity/ConnectivityBadge';

export function App() {
  return (
    <div className="min-h-dvh w-full overflow-x-hidden bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold tracking-tight text-teal-800 sm:text-xl">
              Hucha
            </h1>
            <p className="truncate text-xs text-slate-500">
              Economía doméstica compartida
            </p>
          </div>
          <ConnectivityBadge />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900 sm:text-lg">
            Aplicación lista para trabajar sin conexión
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Base PWA offline-first operativa para Android y Windows. Tus datos
            vivirán en local y se sincronizarán de forma cifrada en los próximos
            bloques.
          </p>
        </section>
      </main>
    </div>
  );
}
