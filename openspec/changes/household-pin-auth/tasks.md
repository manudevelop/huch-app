# Tasks: household-pin-auth

## 1. Git Flow e instalación de SQLite WASM

- [x] 1.1 Crear el Issue en GitHub para el Slice 1 (`household-pin-auth`) y abrir la rama `feature/household-pin-auth` desde `develop` (verificar con `gh issue view` y `git branch --show-current` igual a `feature/household-pin-auth`).
- [x] 1.2 Instalar `@sqlite.org/sqlite-wasm` y configurar `optimizeDeps.exclude` en `vite.config.ts` para preservar la resolución de `sqlite3.wasm` (verificar ejecutando `npm run typecheck` y `npm test` sin errores).

## 2. Infraestructura criptográfica con Web Crypto (TDD)

- [x] 2.1 **TDD Rojo -> Verde -> Refactor** para `masterKey`: escribir primero pruebas unitarias en `src/infrastructure/crypto/masterKey.test.ts` verificando derivación PBKDF2, creación de testigo cifrado AES-256-GCM (sin almacenar texto plano), validación positiva con clave correcta y rechazo con clave incorrecta; confirmar fallo en rojo, implementar `src/infrastructure/crypto/masterKey.ts` y verificar que `npm test` pasa en verde.
- [x] 2.2 **TDD Rojo -> Verde -> Refactor** para `pinHash`: escribir primero pruebas unitarias en `src/infrastructure/crypto/pinHash.test.ts` cubriendo validación de formato (4–6 dígitos numéricos), sal única aleatoria por hash, verificación correcta e incorrecta; confirmar fallo en rojo, implementar `src/infrastructure/crypto/pinHash.ts` y verificar que `npm test` pasa en verde.

## 3. Motor SQLite WASM local y migraciones versionadas (TDD)

- [x] 3.1 **TDD Rojo -> Verde -> Refactor** para `SqlExecutor` en memoria y `runMigrations`: escribir primero pruebas en `src/infrastructure/db/migrations.test.ts` verificando activación de `PRAGMA foreign_keys = ON`, ejecución secuencial de migraciones sobre BD vacía, idempotencia al reabrir BD ya migrada y creación de tablas `household` y `users`; confirmar fallo en rojo, implementar `src/infrastructure/db/types.ts`, `src/infrastructure/db/sqliteMemory.ts` y `src/infrastructure/db/migrations.ts`, y verificar que `npm test` pasa en verde.
- [x] 3.2 Implementar el cliente SQLite en Web Worker (`src/infrastructure/db/sqliteWorker.ts` y `src/infrastructure/db/sqliteClient.ts`) con VFS `opfs-sahpool` y respaldo controlado a `:memory:` cuando OPFS no está disponible, cubriendo el protocolo RPC y el manejo de errores/fallback con pruebas unitarias en `src/infrastructure/db/sqliteClient.test.ts` (verificar con `npm test` y `npm run typecheck`).

## 4. Dominio y repositorios de hogar y miembros (TDD)

- [x] 4.1 **TDD Rojo -> Verde -> Refactor** para `householdService` y `householdRepository`: escribir pruebas sobre SQLite real en memoria en `src/features/household/householdService.test.ts` cubriendo creación atómica del hogar + primer miembro, rechazo de datos inválidos (nombre vacío, clave < 8 caracteres, confirmación distinta, PIN inválido), verificación de clave maestra y edición de nombre del hogar incrementando `revision`; confirmar fallo en rojo, implementar `householdRepository.ts` y `householdService.ts`, y verificar `npm test`.
- [x] 4.2 **TDD Rojo -> Verde -> Refactor** para `memberService` y `memberRepository`: escribir pruebas sobre SQLite real en memoria en `src/features/auth/memberService.test.ts` cubriendo listado de activos, login por perfil + PIN válido/inválido, alta de nuevo conviviente, renombrado, cambio de PIN propio (exigiendo PIN actual), restablecimiento de PIN olvidado, desactivación lógica y protección del último miembro activo; confirmar fallo en rojo, implementar `memberRepository.ts` y `memberService.ts`, y verificar `npm test`.

## 5. Interfaz mobile-first: onboarding, desbloqueo por PIN y gestión de miembros (TDD)

- [x] 5.1 **TDD Rojo -> Verde -> Refactor** para `HouseholdSetupForm`: escribir pruebas de componente en `src/features/household/HouseholdSetupForm.test.tsx` cubriendo validaciones de formulario y alta completa del hogar + primer miembro; confirmar fallo en rojo, implementar `HouseholdSetupForm.tsx` y verificar `npm test`.
- [x] 5.2 **TDD Rojo -> Verde -> Refactor** para `PinLoginView`: escribir pruebas de componente en `src/features/auth/PinLoginView.test.tsx` cubriendo selección de perfil activo, entrada de PIN correcta, error de PIN incorrecto manteniendo perfil seleccionado y exclusión de miembros inactivos; confirmar fallo en rojo, implementar `PinLoginView.tsx` y verificar `npm test`.
- [x] 5.3 **TDD Rojo -> Verde -> Refactor** para `HouseholdSettingsCard` y `MembersPanel`: escribir pruebas de componente en `src/features/auth/MembersPanel.test.tsx` cubriendo edición de nombre del hogar, alta de miembro, renombrado, cambio de PIN propio, restablecimiento de PIN de otro miembro, desactivación y bloqueo al intentar desactivar el último activo; confirmar fallo en rojo, implementar ambos componentes y verificar `npm test`.
- [x] 5.4 **TDD Rojo -> Verde -> Refactor** para la integración completa en `App.tsx` y `main.tsx`: ampliar `src/app/App.test.tsx` (manteniendo las aserciones vigentes de `pwa-offline-shell`) con el flujo completo `onboarding -> sesión activa -> cambio rápido de usuario -> login por PIN -> gestión de miembros` sobre SQLite real en memoria y aviso si `isPersistent === false`; implementar la integración en `App.tsx` y `main.tsx`, y verificar `npm test`, `npm run typecheck` y `npm run build` (comprobando que `sqlite3.wasm` se incluye en `dist/` y en el precaché de `dist/sw.js`).

## 6. Entrega por Pull Request y verificación CI

- [ ] 6.1 Hacer commit y push en `feature/household-pin-auth`, abrir la Pull Request hacia `develop` enlazando el Issue del Slice 1 (`Closes #<n>`), y verificar mediante `gh pr checks` que el pipeline de CI (`typecheck`, `test`, `build`) finaliza en verde.

## Workflow follow-up

- Revisar y fusionar la PR en `develop` (el cierre del Issue se realizará automáticamente al ser `develop` la rama por defecto).
- Archivar el cambio `household-pin-auth` con `/openspec-archive-change` sobre una rama `chore/archive-household-pin-auth` entregada mediante PR hacia `develop`.
