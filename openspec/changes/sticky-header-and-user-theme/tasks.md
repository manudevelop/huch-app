# Tasks

## 1. Git Flow inicial

- [x] 1.1 Crear la GitHub Issue para el slice `sticky-header-and-user-theme` en el repositorio y verificar que queda abierta con su número asignado.
- [x] 1.2 Crear la rama `feature/sticky-header-and-user-theme` desde `develop` actualizado y verificar con `git status` que el árbol parte limpio.

## 2. Almacenamiento local y controlador de tema por usuario (TDD)

- [x] 2.1 Escribir primero pruebas unitarias fallidas en `src/features/preferences/userPreferencesStore.test.ts` cubriendo valor por defecto (`system`), guardado y lectura aislada por `userId` en `localStorage` (`huchapp:user-prefs:v1:<userId>`), recuperación segura ante JSON corrupto o valores desconocidos y tolerancia si `storage` lanza error; verificar RED e implementar `src/features/preferences/userPreferencesStore.ts` hasta pasar en GREEN con `npx vitest run src/features/preferences/userPreferencesStore.test.ts`.
- [x] 2.2 Escribir primero pruebas unitarias fallidas en `src/features/preferences/useThemePreference.test.tsx` cubriendo seguimiento de `prefers-color-scheme` cuando `activeUserId` es `null` (sin sesión), carga y aplicación inmediata al cambiar de `activeUserId`, actualización reactiva ante eventos `change` de `matchMedia`, sincronización de clase `dark` en `document.documentElement`, `colorScheme` y `<meta name="theme-color">` (`#0f766e` en claro y `#0f172a` en oscuro), y degradación segura si `matchMedia` no existe; verificar RED e implementar `src/features/preferences/useThemePreference.ts` hasta pasar en GREEN con `npx vitest run src/features/preferences/useThemePreference.test.tsx`.

## 3. Modal de ajustes personales de usuario (TDD)

- [x] 3.1 Escribir primero pruebas unitarias fallidas en `src/features/preferences/UserSettingsModal.test.tsx` verificando renderizado condicional (`isOpen`), título con el nombre del usuario, `role="radiogroup"` accesible con opciones `Sistema`, `Claro` y `Oscuro`, estado seleccionado activo, invocación de `onChangeTheme` al cambiar opción y cierre con botón/Escape/backdrop; verificar RED e implementar `src/features/preferences/UserSettingsModal.tsx` reutilizando `Modal` hasta pasar en GREEN con `npx vitest run src/features/preferences/UserSettingsModal.test.tsx`.

## 4. Cabecera fija, integración en `App` y configuración Tailwind v4 / anti-FOUC (TDD)

- [x] 4.1 Configurar `@custom-variant dark (&:where(.dark, .dark *));` y `color-scheme` (`light` / `dark`) en `src/index.css`, y añadir en `index.html` el script inline inicial que sincroniza la clase `.dark` y `<meta name="theme-color">` con `prefers-color-scheme` antes del montaje de React y aplicar clases `dark:` al `<body>`; verificar con `npm run build` que compila sin errores.
- [x] 4.2 Escribir primero pruebas de integración fallidas en `src/app/App.test.tsx` verificando: contenedor raíz con `overflow-x-clip` (sin `overflow-x-hidden`) y `<header>` con `sticky top-0 z-30`, ocultación del botón de ajustes sin sesión activa, apertura de `UserSettingsModal` desde la cabecera con sesión activa, persistencia y aislamiento de tema entre dos convivientes en el mismo dispositivo, retorno al tema del sistema al pulsar `Cambiar usuario` (`lockSession`) y cierre automático del modal al bloquear sesión; verificar RED e integrar la cabecera fija compacta, `useThemePreference` y `UserSettingsModal` en `src/app/App.tsx` hasta pasar en GREEN con `npx vitest run src/app/App.test.tsx`.

## 5. Soporte completo de paleta oscura en todos los componentes UI

- [x] 5.1 Adaptar con variantes `dark:*` coherentes y legibles el shell, componentes compartidos y vistas de acceso/hogar: `src/app/App.tsx`, `src/shared/ui/Modal.tsx`, `src/shared/ui/ConfirmDialog.tsx`, `src/shared/ui/MobileFab.tsx`, `src/shared/connectivity/ConnectivityBadge.tsx`, `src/features/auth/PinLoginView.tsx`, `src/features/auth/MembersPanel.tsx`, `src/features/household/HouseholdSetupForm.tsx`, `src/features/household/HouseholdSettingsCard.tsx`, `src/features/sync/DriveSyncCard.tsx`, `src/features/sync/JoinHouseholdDriveCard.tsx` y `src/features/sync/SyncConflictsModal.tsx`; verificar con `npx vitest run src/shared src/features/auth src/features/household src/features/sync`.
- [x] 5.2 Adaptar con variantes `dark:*` coherentes y legibles los paneles operativos de economía doméstica: `src/features/transactions/TransactionsPanel.tsx`, `src/features/receipts/ReceiptViewerModal.tsx`, `src/features/scheduled/ScheduledPanel.tsx`, `src/features/budgets/BudgetsPanel.tsx`, `src/features/accounts/AccountsPanel.tsx` y `src/features/categories/CategoriesPanel.tsx`; verificar con `npx vitest run src/features/transactions src/features/receipts src/features/scheduled src/features/budgets src/features/accounts src/features/categories`.

## 6. Validación integral y entrega por Pull Request

- [x] 6.1 Ejecutar validación integral en local: `npm run typecheck`, `npm test`, `npm run build` y `openspec validate sticky-header-and-user-theme --strict`, verificando 0 errores y 0 advertencias.
- [x] 6.2 Hacer commit de los cambios en `feature/sticky-header-and-user-theme`, subir la rama al remoto y abrir la Pull Request hacia `develop` vinculada con `Closes #<issue>` verificando que GitHub Actions CI pase en verde.

## Workflow follow-up

- Una vez aprobada y fusionada la PR a `develop`, archivar el cambio `sticky-header-and-user-theme` y sincronizar las specs (`pwa-offline-shell` y `user-preferences-and-theme`) en una rama `chore/archive-sticky-header-and-user-theme` entregada mediante PR a `develop`.
- Actualizar la tabla de progreso en `README.md` durante el archivado.
