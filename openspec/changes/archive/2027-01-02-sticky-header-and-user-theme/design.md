# Design

## Context

Actualmente `src/app/App.tsx` ya declara `<header className="sticky top-0 z-10 ...">`, pero el elemento contenedor raíz usa `overflow-x-hidden`. En CSS, declarar `overflow-x: hidden` computa `overflow-y: auto` en el mismo contenedor, atrapando el contexto de posicionamiento de `position: sticky` e impidiendo que la cabecera quede anclada al viewport durante el scroll.

Por otro lado, la aplicación usa Tailwind CSS v4 (`@import "tailwindcss";` en `src/index.css`) sin variante `dark` controlada por clase ni gestión de preferencias de usuario. Los 18 componentes de interfaz en `src/app/`, `src/features/**` y `src/shared/**` utilizan clases de paleta clara fija (`bg-slate-50`, `bg-white`, `text-slate-900`, etc.). Véase `proposal.md` para la motivación y el alcance.

Restricciones relevantes:
- PWA mobile-first para Android y Windows sin nuevas dependencias externas.
- `jsdom` en Vitest no implementa `window.matchMedia` por defecto, por lo que la lectura del tema del SO debe degradar con seguridad cuando `matchMedia` no exista.
- Las preferencias de usuario son estrictamente locales por dispositivo y usuario (`localStorage`), sin tocar el esquema SQLite ni `syncTypes.ts`.
- Capas `z-index` existentes: `MobileFab` usa `z-30` (abajo derecha), `Modal` y `ReceiptViewerModal` usan `z-50`, y `ConfirmDialog` usa `z-[60]`.

## Goals / Non-Goals

**Goals:**
- Hacer que el `<header>` (barra superior + `<nav>` de pestañas) permanezca siempre fijo en la parte superior del viewport al hacer scroll en móvil y escritorio sin introducir scroll horizontal ni interferir con modales o confirmaciones.
- Compactar los controles de la fila superior en pantallas estrechas para añadir el botón de **Ajustes** manteniendo `Cambiar usuario` y `ConnectivityBadge` accesibles en un mínimo de altura vertical.
- Introducir un módulo limpio y extensible de preferencias locales por usuario (`src/features/preferences/`) con selector de tema (`Sistema`, `Claro`, `Oscuro`) accesible desde `UserSettingsModal`.
- Activar modo oscuro controlado por clase en Tailwind CSS v4, sincronizar `color-scheme` y `<meta name="theme-color">`, evitar el parpadeo claro inicial si el SO está en oscuro y adaptar los 18 componentes de UI con contraste legible.

**Non-Goals:**
- No crear tablas en SQLite ni sincronizar preferencias por Google Drive.
- No añadir un contexto global de React si el estado derivado en `App.tsx` (a partir de `activeUser?.id`) resuelve el flujo de forma más directa y simple de probar.
- No rediseñar la estructura de navegación de pestañas ni mover `Cambiar mi PIN` fuera de `MembersPanel`.

## Decisions

### 1. Corrección de cabecera fija con `overflow-x-clip` y compactación responsive
- **Decisión**:
  - En `src/app/App.tsx`, sustituir `overflow-x-hidden` en el contenedor raíz por `overflow-x-clip`. A diferencia de `hidden`, `clip` recorta desbordamiento horizontal sin crear un contenedor de scroll, permitiendo que `sticky top-0` funcione con el scroll real del viewport en Chrome/Android y Edge/Windows.
  - Elevar el `<header>` a `z-30` (por encima del contenido y tarjetas, por debajo de `Modal` `z-50` y `ConfirmDialog` `z-[60]`, y sin colisionar en posición con `MobileFab` que está en `bottom-5 right-4`).
  - Mantener fijas ambas filas del `<header>` (barra superior + pestañas) y compactar la fila superior en pantallas estrechas (`< sm`): mostrar el nombre de usuario en un botón interactivo compacto con icono de ajustes (`aria-label="Ajustes de <nombre>"`) y reducir el padding vertical en móvil para minimizar la altura fija. Mantener visible el botón `Cambiar usuario` (con texto completo o `aria-label="Cambiar usuario"` accesible para no romper `member-pin-auth`).
- **Alternativas consideradas**:
  - `position: fixed` en el `<header>` con `padding-top` manual en `<main>`: frágil cuando cambia la altura de la cabecera (con/sin sesión, 1 o 2 filas en móvil). `sticky` + `overflow-x-clip` se adapta automáticamente a cualquier altura.
  - Ocultar la fila superior al hacer scroll dejando solo las pestañas: añade complejidad de scroll-listeners y oculta el estado de conectividad y cambio rápido de usuario.

### 2. Activación de modo oscuro por clase en Tailwind CSS v4 y soporte nativo de controles
- **Decisión**:
  - Configurar `@custom-variant dark (&:where(.dark, .dark *));` en `src/index.css`, acompañado de `color-scheme: light;` en `:root` y `color-scheme: dark;` en `:root.dark` para que controles nativos (`<input type="date">`, `<select>`, barras de scroll en Windows/Android) adopten automáticamente la apariencia oscura.
  - Añadir en `index.html` un pequeño script inline síncrono en `<head>` antes de cargar `src/main.tsx` que compruebe `window.matchMedia('(prefers-color-scheme: dark)').matches` y añada la clase `dark` + actualice `<meta name="theme-color">` al arrancar. Como sin sesión la app siempre sigue al sistema, esto elimina el pantallazo claro durante la carga de SQLite WASM cuando el SO está en oscuro.
  - Actualizar dinámicamente `<meta name="theme-color">` desde el controlador de tema (`#0f766e` en claro y `#0f172a` en oscuro) para la barra de sistema de la PWA en Android y Windows.
- **Alternativas consideradas**:
  - Depender solo de `@media (prefers-color-scheme: dark)`: no permite que un usuario fuerce `Claro` u `Oscuro` independientemente del SO.
  - Atributo `data-theme="dark"` en lugar de clase `.dark`: equivalente, pero `.dark` es el estándar de Tailwind y hace `@custom-variant dark` más idiomático.

### 3. Módulo de preferencias locales por usuario (`src/features/preferences/`)
- **Decisión**: Crear un módulo pequeño y autocontenido:
  - `userPreferencesStore.ts`:
    - Tipo `ThemePreference = 'system' | 'light' | 'dark'` y `UserPreferences = { theme: ThemePreference }`.
    - Clave por usuario en `localStorage`: `huchapp:user-prefs:v1:<userId>`.
    - Funciones puras/seguras `loadUserPreferences(userId, storage?)` y `saveUserPreferences(userId, prefs, storage?)` con validación defensiva (si `storage` lanza error o contiene JSON inválido o valor desconocido, devuelve `{ theme: 'system' }`).
  - `useThemePreference.ts`:
    - Recibe `activeUserId: string | null`.
    - Cuando `activeUserId === null`, fuerza la preferencia activa efectiva a `'system'` (no lee ni aplica la preferencia del usuario anterior).
    - Cuando `activeUserId !== null`, carga `loadUserPreferences(activeUserId)` y expone `{ themePreference, effectiveTheme, setThemePreference }`.
    - Suscribe un listener reactivo a `window.matchMedia('(prefers-color-scheme: dark)')` (protegido si `matchMedia` no existe en el entorno de test) y sincroniza en `useEffect` la clase `.dark` en `document.documentElement`, `document.documentElement.style.colorScheme` y el atributo `content` de `<meta name="theme-color">`.
  - `UserSettingsModal.tsx`:
    - Reutiliza `src/shared/ui/Modal.tsx` con título `Ajustes de ${userName}`.
    - Incluye un grupo de opciones accesible (`role="radiogroup"`, `aria-label="Apariencia"`) con `Sistema`, `Claro` y `Oscuro` y nota aclaratoria de que las preferencias se guardan solo en este dispositivo para este usuario.
    - Se cierra automáticamente al ejecutar `lockSession()` en `App.tsx`.
- **Alternativas consideradas**:
  - Guardar un único JSON con mapa `{ [userId]: prefs }` bajo una sola clave: funciona igual, pero separar por `userId` evita reescribir preferencias de otros usuarios y simplifica la limpieza por perfil si se necesitara en el futuro.
  - Guardar también un "último tema usado" para la pantalla de PIN: descartado porque en dispositivos compartidos del hogar el tema manual de un conviviente se impondría al siguiente al bloquear sesión.

### 4. Paleta oscura sistemática en los 18 componentes UI
- **Decisión**: Aplicar una tabla de correspondencia consistente en todos los componentes (`App.tsx`, `Modal.tsx`, `ConfirmDialog.tsx`, `MobileFab.tsx`, `ConnectivityBadge.tsx`, `PinLoginView.tsx`, `MembersPanel.tsx`, `HouseholdSetupForm.tsx`, `HouseholdSettingsCard.tsx`, `AccountsPanel.tsx`, `CategoriesPanel.tsx`, `TransactionsPanel.tsx`, `ReceiptViewerModal.tsx`, `ScheduledPanel.tsx`, `BudgetsPanel.tsx`, `DriveSyncCard.tsx`, `JoinHouseholdDriveCard.tsx`, `SyncConflictsModal.tsx` e `index.html`):
  - Fondo global: `bg-slate-50 dark:bg-slate-950`, texto base `text-slate-900 dark:text-slate-100`.
  - Cabecera fija: `bg-white/90 dark:bg-slate-900/90 border-slate-200 dark:border-slate-800`.
  - Tarjetas y modales: `bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800`.
  - Superficies secundarias / inputs: `bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500`.
  - Textos secundarios/terciarios: `text-slate-700 dark:text-slate-200`, `text-slate-600 dark:text-slate-300`, `text-slate-500 dark:text-slate-400`.
  - Acento de marca: botones primarios `bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white`; títulos/enlaces `text-teal-800 dark:text-teal-300`.
  - Estados semánticos (`emerald`, `amber`, `rose`, `teal` suaves): fondos oscuros translúcidos (`dark:bg-rose-950/50 dark:border-rose-900 dark:text-rose-200`, `dark:bg-amber-950/50 dark:border-amber-800 dark:text-amber-200`, `dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-200`).
- **Motivo**: Evita huecos visuales (como inputs blancos brillantes o badges ilegibles sobre fondo oscuro) sin necesidad de crear un sistema complejo de CSS custom properties manuales.

## Risks / Trade-offs

- **[Contraste insuficiente o algún componente olvidado en modo oscuro]** → En `tasks.md` se listan explícitamente todos los componentes agrupados por bloque y se incluye revisión manual y en build de la paleta completa, además de soporte de `color-scheme: dark` para inputs nativos.
- **[`overflow-x-clip` y compatibilidad de navegadores]** → `overflow-x: clip` tiene soporte completo en Chrome/Android (desde v90) y Edge/Windows (desde v90), muy por debajo de los requisitos de OPFS/SQLite WASM ya exigidos por HuchApp.
- **[Entorno de pruebas `jsdom` sin `window.matchMedia`]** → `useThemePreference` comprueba `typeof window !== 'undefined' && typeof window.matchMedia === 'function'` antes de invocar `matchMedia`, devolviendo `light` como fallback seguro cuando no está disponible y permitiendo mockear `matchMedia` en tests unitarios para validar el modo `Sistema`.
- **[Almacenamiento `localStorage` bloqueado en navegación privada estricta]** → `userPreferencesStore` envuelve accesos en `try/catch` para que la app siga funcionando en memoria durante la sesión sin fallar.
