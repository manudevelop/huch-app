# Tasks

## 1. Preparación Git Flow

- [x] 1.1 Crear el GitHub Issue (#53) y la rama `feature/auto-release-tag-and-github-release` desde `develop` actualizado; verificar con `git branch --show-current`.

## 2. Extractor determinista de notas de versión (TDD)

- [x] 2.1 Escribir primero los tests en rojo en `src/shared/changelog/changelogCore.test.ts` (para `extractReleaseNotes`: versión existente, exclusión de `[Unreleased]` y de otras versiones, error en versión inexistente o changelog inválido) y en `src/shared/changelog/changelogScripts.test.ts` (para `scripts/extract-release-notes.ts` con versión por defecto desde `package.json`, versión explícita y error si no existe); verificar que fallan antes de implementar.
- [x] 2.2 Implementar `extractReleaseNotes` en `src/shared/changelog/changelogCore.ts`, crear `scripts/extract-release-notes.ts` y registrar `changelog:notes` en `package.json`; verificar pasando `npx vitest run src/shared/changelog/changelogCore.test.ts src/shared/changelog/changelogScripts.test.ts` y ejecutando `npm run changelog:notes`.

## 3. Workflow automático de Tag + GitHub Release y deduplicación de Pages (TDD)

- [x] 3.1 Escribir primero los tests en rojo en `src/shared/changelog/releaseWorkflow.test.ts` verificando que `.github/workflows/release.yml` se dispara en `push` a `main`, tiene `contents: write`, comprueba existencia previa del tag `vX.Y.Z` (idempotencia), valida `--release`, extrae notas con `scripts/extract-release-notes.ts` y crea la Release sin `--generate-notes`, y que `.github/workflows/pages.yml` ya no contiene el trigger redundante `release:`; verificar que fallan antes de implementar.
- [x] 3.2 Crear `.github/workflows/release.yml`, retirar el trigger `release:` de `.github/workflows/pages.yml` y actualizar `README.md` documentando la publicación automática de tag y GitHub Release en `main`; verificar pasando `npx vitest run src/shared/changelog/releaseWorkflow.test.ts`.

## 4. Validación integral y entrega por Pull Request

- [x] 4.1 Ejecutar localmente `npm run changelog:check`, `npm run changelog:check -- --release`, `npm run changelog:notes`, `npm run typecheck`, `npm test` y `npm run build` sin errores.
- [x] 4.2 Commitear todos los cambios en `feature/auto-release-tag-and-github-release`, abrir la Pull Request hacia `develop` vinculada al Issue (`Closes #53`) y verificar que todas las comprobaciones de CI finalizan en verde.

## Workflow follow-up

- Archivar el cambio `auto-release-tag-and-github-release` en una rama `chore/archive-auto-release-tag-and-github-release` desde `develop` una vez fusionada la PR.
