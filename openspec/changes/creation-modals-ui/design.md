# Design

## Context

Las seis pestañas de HuchApp (`TransactionsPanel`, `ScheduledPanel`, `BudgetsPanel`, `AccountsPanel`, `CategoriesPanel`, `MembersPanel`) gestionan actualmente sus formularios de alta como tarjetas permanentes encima o debajo de los listados. Ya existe una modal puntual para visualizar tickets (`ReceiptViewerModal.tsx`), pero no existe un primitivo de diálogo compartido ni un botón flotante móvil (`FAB`). Véase `proposal.md` para la motivación y el alcance.

Restricciones relevantes:
- Target: PWA mobile-first en Android y escritorio en Windows, Tailwind CSS v4, sin dependencias nuevas de UI.
- Privacidad de hogar de confianza: al cerrar sesión (`lockSession`) o cambiar de pestaña, las modales abiertas se desmontan automáticamente con su panel sin dejar datos personales en pantalla.
- Mantener sin cambios las firmas de props de los servicios y callbacks (`onCreate*`) desde `App.tsx`.

## Goals / Non-Goals

**Goals:**
- Introducir un componente reutilizable `Modal` (`src/shared/ui/Modal.tsx`) y un botón flotante móvil reutilizable `MobileFab` (`src/shared/ui/MobileFab.tsx`) con accesibilidad completa (`role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `Escape`, backdrop click, bloqueo de scroll de `document.body` mientras está abierto).
- Encapsular los 6 formularios de alta existentes dentro de `Modal` manteniendo cada formulario en su propio panel para minimizar acoplamiento y conservar intacta la lógica de estado local y validaciones.
- Separar el estado de error de la modal (`createError`) del error de acciones sobre la lista (`error`) para que los errores de validación aparezcan siempre dentro del diálogo abierto y los avisos de confirmación (`feedback`) aparezcan en la vista principal al cerrarse.
- Evitar solapamiento del FAB móvil en Android reservando espacio inferior en `<main>` (`pb-24 sm:pb-8`).

**Non-Goals:**
- No se introduce React Portal ni librerías externas (`@headlessui/react`, Radix, etc.): un overlay `fixed inset-0 z-50` como el ya probado en `ReceiptViewerModal` es ligero, funciona de forma determinista en jsdom/Vitest y no añade peso al bundle PWA.
- No se migran a modal los formularios de edición inline, `+ Subcategoría`, `Cambiar mi PIN` ni la confirmación inline de pendientes.
- No se refactoriza `ReceiptViewerModal.tsx` en este slice.

## Decisions

### 1. Componente `Modal` propio en `src/shared/ui/Modal.tsx`
- **Decisión**: Crear un componente controlado `Modal` con props `isOpen`, `title`, `onClose`, `disableClose` (cuando `busy === true`), `maxWidthClass` (por defecto `max-w-xl`, ampliable a `max-w-2xl` para `BudgetsPanel` y `ScheduledPanel`), y `children`.
- **Comportamiento técnico**:
  - Usa `useId()` para vincular `aria-labelledby` al `<h2>` de la cabecera.
  - Escucha `keydown` en `window` para cerrar con `Escape` cuando `isOpen && !disableClose`.
  - Cierra al hacer clic en el backdrop (`event.target === event.currentTarget`) cuando `!disableClose`.
  - Estructura `flex max-h-[90dvh] flex-col overflow-hidden` con cabecera fija (`title` + botón `Cerrar`) y cuerpo `overflow-y-auto p-5`, garantizando usabilidad en pantallas móviles pequeñas con teclado virtual abierto.
  - Bloquea `document.body.style.overflow = 'hidden'` mientras está abierto y restaura el valor anterior en cleanup.
- **Alternativas consideradas**:
  - `<dialog>` nativo con `showModal()`: en jsdom (Vitest) `HTMLDialogElement.prototype.showModal` no está implementado de serie y requiere polyfills frágiles; el `div` con `role="dialog" aria-modal="true"` es consistente con `ReceiptViewerModal` y totalmente compatible con Testing Library y lectores de pantalla.
  - Librería externa (Radix / Headless UI): innecesaria para un diálogo sencillo y aumenta el tamaño del bundle offline.

### 2. Botón contextual en cada panel + `MobileFab` (`sm:hidden`)
- **Decisión**: Cada panel renderiza un botón contextual primario en la barra de cabecera de su sección principal (`+ Añadir movimiento`, `+ Nueva planificación`, `+ Nuevo presupuesto`, `+ Nueva cuenta`, `+ Nueva categoría`, `+ Añadir conviviente`) junto con `<MobileFab>` visible solo en móvil (`sm:hidden`, `fixed right-4 bottom-5 z-30`) cuando `!isCreateOpen` y la creación está habilitada.
- **Motivo**: Mantiene toda la lógica de apertura/estado de creación encapsulada dentro de cada panel sin inflar `App.tsx` con estado modal de 6 dominios distintos, y garantiza que al cambiar de pestaña el estado se reinicie limpiamente.
- **Alternativas consideradas**:
  - Elevar `createModalOpen` a `App.tsx`: acoplaría el contenedor raíz a las precondiciones de cada panel (como `activeAccounts.length === 0`) y obligaría a pasar props extra a los 6 paneles.

### 3. Separación de estado de error de creación vs. lista y reseteo al cerrar/abrir
- **Decisión**: Cada panel mantiene `isCreateOpen` y `createError` independientes de `error` (acciones inline de edición/borrado en la lista) y `feedback` (éxito visible tras cerrar).
- **Ciclo de vida**:
  - Al pulsar `+ Añadir ...` / FAB: limpia `createError` y `feedback`, abre la modal (`setIsCreateOpen(true)`).
  - Si falla validación o promesa `onCreate*`: establece `createError` (renderizado con `role="alert"` dentro de la modal) y mantiene la modal abierta con los campos tal cual los escribió el usuario.
  - Si `onCreate*` resuelve con éxito: reinicia los campos del formulario, limpia `createError`, cierra la modal (`setIsCreateOpen(false)`) y establece `feedback` en el panel principal.
  - Al cancelar/cerrar sin guardar: cierra la modal y limpia `createError`.
- **Nota sobre `TransactionsPanel` y `MasterKeyLockedError`**: cuando se crea un movimiento con ticket y falla el cifrado del ticket por clave maestra bloqueada, `onCreateTransaction` lanza `MasterKeyLockedError` después de haber guardado el movimiento; en ese caso el error se muestra en la modal y el usuario ve el aviso de desbloqueo al cerrar, o puede reintentar/desbloquear. Para evitar duplicar movimientos accidentalmente en ese caso límite, se mantiene el comportamiento actual del servicio sin alterarlo.

### 4. Ubicación del botón contextual en cada pestaña
- **`TransactionsPanel`**: cabecera de la tarjeta `Historial` (debajo de las tarjetas de saldo de cuentas) con `+ Añadir movimiento` + aviso de "sin cuentas activas" si `activeAccounts.length === 0`.
- **`ScheduledPanel`**: cabecera de `Pendientes por confirmar` junto al selector de horizonte, con `+ Nueva planificación` (deshabilitado + aviso si `activeAccounts.length === 0`).
- **`BudgetsPanel`**: cabecera de `Seguimiento de presupuestos` junto al selector de fecha de consulta, con `+ Nuevo presupuesto` (deshabilitado + aviso si `activeAccounts.length === 0`).
- **`AccountsPanel`**: cabecera superior de la vista de cuentas junto al checkbox `Mostrar archivadas`, con `+ Nueva cuenta`.
- **`CategoriesPanel`**: cabecera superior de `Categorías compartidas (2 niveles)` junto al checkbox `Mostrar archivadas`, con `+ Nueva categoría`.
- **`MembersPanel`**: cabecera de `Miembros del hogar` junto a `Cambiar mi PIN`, con `+ Añadir conviviente`.

## Risks / Trade-offs

- **[Tests existentes asumían formularios visibles al montar]** → Se actualizarán de forma ordenada (TDD) los tests de los 6 paneles y `App.test.tsx` para abrir la modal con el botón contextual antes de rellenar campos, y se añadirán pruebas nuevas que verifiquen explícitamente que el formulario NO está visible antes de pulsar añadir y que la modal se cierra tras guardar.
- **[Teclado virtual móvil en formularios largos como Presupuestos o Planificaciones]** → `max-h-[90dvh]` con `overflow-y-auto` en el cuerpo y botón de envío accesible al final del formulario permiten desplazarse cómodamente sin desbordamiento horizontal.
- **[FAB tapando el último botón de acción en móvil]** → Se añade `pb-24 sm:pb-8` en `<main>` de `App.tsx` para dejar holgura suficiente en pantallas estrechas.
