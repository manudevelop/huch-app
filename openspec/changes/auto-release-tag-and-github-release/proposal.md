# Proposal

## Why

Ahora que HuchApp consolida `CHANGELOG.md` y el número SemVer en `package.json` antes de cada merge a `main`, publicar automáticamente el tag Git `vX.Y.Z` y la GitHub Release correspondiente al aterrizar un cambio en `main` aporta trazabilidad inmutable por versión y un registro claro en GitHub sin duplicar redacción ni exponer enlaces internos a Pull Requests.

## What Changes

- **Extracción determinista de notas de versión**: se añade `extractReleaseNotes` en el núcleo del changelog y el script CLI `scripts/extract-release-notes.ts` (`npm run changelog:notes`), que devuelve únicamente el bloque Markdown de la versión solicitada (o la de `package.json` por defecto) tal como figura en `CHANGELOG.md`, sin `[Unreleased]` ni enlaces internos.
- **Publicación automática de tag y GitHub Release al llegar a `main`**: se añade el workflow `.github/workflows/release.yml`, disparado en `push` a `main`, que comprueba de forma idempotente si ya existe el tag `vX.Y.Z`; si no existe, valida `CHANGELOG.md` en modo `--release`, extrae las notas de la versión y crea el tag `vX.Y.Z` junto con la GitHub Release titulada `HuchApp vX.Y.Z` usando ese bloque como cuerpo (sin autogeneración de PRs).
- **Eliminación de despliegue duplicado en GitHub Pages**: se retira el trigger redundante `release: types: [published]` de `.github/workflows/pages.yml` para que publicar la GitHub Release tras un push a `main` no ejecute un segundo despliegue innecesario.
- **Documentación**: se actualiza `README.md` reflejando la creación automática de tag y GitHub Release al fusionar en `main`.

### Fuera de alcance

- Modificar `package.json`, `CHANGELOG.md` o crear commits de vuelta hacia `main` o `develop` desde GitHub Actions.
- Adjuntar artefactos binarios/zip personalizados a la GitHub Release más allá de las notas extraídas de `CHANGELOG.md`.
- Cambiar la página estática `/changelog/` o la visualización de la versión dentro de la interfaz PWA.

## Capabilities

### New Capabilities
<!-- Ninguna: se amplía la capacidad existente user-changelog -->

### Modified Capabilities
- `user-changelog`: Se añade la extracción determinista del bloque de notas por versión desde `CHANGELOG.md` y la publicación automática e idempotente del tag `vX.Y.Z` y la GitHub Release al llegar una nueva versión a `main` sin duplicar despliegues.

## Impact

- **Núcleo y scripts**: `src/shared/changelog/changelogCore.ts`, `src/shared/changelog/changelogCore.test.ts`, `scripts/extract-release-notes.ts`, `src/shared/changelog/changelogScripts.test.ts`, `package.json`.
- **Workflows de GitHub Actions**: nuevo `.github/workflows/release.yml` y ajuste en `.github/workflows/pages.yml` (+ test de contrato en `src/shared/changelog/releaseWorkflow.test.ts`).
- **Documentación**: `README.md`.
