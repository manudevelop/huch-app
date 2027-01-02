# Tasks

## 1. Preparación Git Flow

- [x] 1.1 Crear un GitHub Issue describiendo el slice `user-changelog-and-versioning` y crear la rama `feature/user-changelog-and-versioning` desde `develop`; verificar con `git status` y `git branch --show-current` que el trabajo parte de `develop`.

## 2. Núcleo del changelog, validación y consolidación SemVer

- [x] 2.1 Escribir primero los tests unitarios en `src/shared/changelog/changelogCore.test.ts` (rojo) cubriendo parseo de `CHANGELOG.md`, secciones permitidas (`Cambios importantes`, `Novedades`, `Mejoras`, `Correcciones`), rechazo de enlaces a PRs/issues/commits, referencias `#123` y hashes, inferencia automática de SemVer (`major`/`minor`/`patch`), override manual, consolidación de `[Unreleased]` a `[X.Y.Z] - YYYY-MM-DD`, error si `[Unreleased]` está vacío y validación en modo `--release` (exigiendo `[Unreleased]` vacío y coincidencia con `package.json`); verificar que los tests fallan antes de implementar.
- [x] 2.2 Implementar `src/shared/changelog/changelogCore.ts` hasta pasar todos los tests unitarios de `changelogCore.test.ts` (`npm test -- src/shared/changelog/changelogCore.test.ts` en verde).
- [x] 2.3 Crear los scripts CLI `scripts/check-changelog.ts` y `scripts/release-changelog.ts` y registrar `changelog:check` y `release` en `package.json`, actualizando `package.json` y `package-lock.json` al consolidar; verificar ejecutando pruebas unitarias/CLI sobre casos válidos e inválidos (incluido `--release` y `patch`/`minor`/`major`).
- [x] 2.4 Crear `CHANGELOG.md` en la raíz con `[Unreleased]` vacío y la versión inicial `0.1.0` redactada en español cotidiano para usuarios finales (sin referencias internas ni enlaces a PRs), y documentar en `README.md` cómo anotar novedades en `[Unreleased]` y consolidar con `npm run release`; verificar ejecutando `npm run changelog:check -- --release` con código de salida `0`.

## 3. Generación de página estática `/changelog/` y soporte PWA

- [x] 3.1 Escribir primero los tests en `src/shared/changelog/changelogHtml.test.ts` y ampliar `src/app/pwaConfig.test.ts` (rojo) para comprobar que el renderizado HTML incluye todas las versiones publicadas en orden descendente, omite siempre `[Unreleased]`, escapa HTML inseguro, usa enlaces relativos respetando la estética claro/oscuro de HuchApp y que `createPwaOptions` excluye `/changelog/` y `<basePath>changelog/` en `navigateFallbackDenylist`; verificar que fallan antes de implementar.
- [x] 3.2 Implementar `src/shared/changelog/changelogHtml.ts`, actualizar `src/app/pwaConfig.ts` con la exclusión de `/changelog/` y añadir en `vite.config.ts` el plugin que sirve `/changelog/` en desarrollo y emite `dist/changelog/index.html` en compilación; verificar pasando `npm test -- src/shared/changelog/changelogHtml.test.ts src/app/pwaConfig.test.ts` y comprobando tras `npm run build` que `dist/changelog/index.html` existe y contiene la versión `0.1.0` sin `[Unreleased]`.

## 4. Versión visible en Hogar y enlace en el pie de página

- [x] 4.1 Escribir primero los tests en `src/shared/changelog/appVersion.test.ts`, `src/features/household/AppVersionCard.test.tsx` y ampliar `src/app/App.test.tsx` (rojo) verificando: cálculo de URL `<basePath>changelog/`, renderizado de la versión actual (`vX.Y.Z`) y enlace accesible al changelog (`target="_blank"`, `rel="noopener noreferrer"`) en la pestaña **Hogar**, y presencia del enlace accesible al changelog en el pie de página global (onboarding, acceso por PIN y sesión activa); verificar que fallan antes de implementar.
- [x] 4.2 Inyectar `__APP_VERSION__` desde `package.json` en `vite.config.ts`, tiparlo en `src/vite-env.d.ts`, implementar `src/shared/changelog/appVersion.ts` y `src/features/household/AppVersionCard.tsx`, e integrar la tarjeta en la pestaña **Hogar** y el enlace al changelog en el pie de página de `src/app/App.tsx`; verificar pasando `npm test -- src/shared/changelog/appVersion.test.ts src/features/household/AppVersionCard.test.tsx src/app/App.test.tsx`.

## 5. Puerta de calidad en CI y entrega por Pull Request

- [x] 5.1 Actualizar `.github/workflows/ci.yml` para ejecutar `npm run changelog:check` en todas las PRs/pushes y `npm run changelog:check -- --release` cuando el evento sea una PR hacia `main` (`github.base_ref == 'main'`) o un push a `main`; verificar revisando la sintaxis del workflow y ejecutando localmente `npm run changelog:check`, `npm run changelog:check -- --release`, `npm run typecheck`, `npm test` y `npm run build` sin errores.
- [ ] 5.2 Confirmar que todos los cambios están commiteados en `feature/user-changelog-and-versioning`, abrir la Pull Request hacia `develop` vinculada al Issue (`Closes #<n>`) y verificar que todas las comprobaciones de GitHub Actions CI finalizan en verde.

## Workflow follow-up

- Archivar el cambio en una rama `chore/archive-user-changelog-and-versioning` desde `develop` una vez integrado y revisado el slice.
