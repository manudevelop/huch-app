# Design

## Context

`CHANGELOG.md` y `package.json` ya llegan consolidados a `main` gracias a `npm run release` y la puerta de calidad de `.github/workflows/ci.yml`. Ver `proposal.md` para el alcance. Actualmente `.github/workflows/pages.yml` escucha tanto `push` a `main` como `release: types: [published]`.

## Goals / Non-Goals

**Goals:**
- Reutilizar el parser y validador puro de `src/shared/changelog/changelogCore.ts` para extraer el bloque exacto de la versión publicada sin duplicar lógica.
- Publicar automáticamente `vX.Y.Z` (tag + GitHub Release) al hacer `push` a `main` de forma 100 % idempotente y sin generar commits adicionales sobre `main`.
- Evitar dobles despliegues en GitHub Pages al publicar la Release.

**Non-Goals:**
- No utilizar `--generate-notes` de GitHub CLI (introduce enlaces a PRs y autores de commits).
- No modificar archivos del repositorio desde GitHub Actions ni hacer back-merge automático a `develop`.

## Decisions

### 1. Extractor puro `extractReleaseNotes` + wrapper CLI `scripts/extract-release-notes.ts`
- **Decisión**: Añadir `extractReleaseNotes(markdown: string, version: string): string` en `src/shared/changelog/changelogCore.ts`, que valida `markdown` (rechazando ruido interno/formato inválido), localiza la versión exacta y formatea únicamente sus secciones `### ...` y bullets `- ...` en orden canónico. En `scripts/extract-release-notes.ts` (registrado como `npm run changelog:notes`), leer `CHANGELOG.md` y usar el argumento opcional `[version]` o `package.json.version` por defecto, imprimiendo el bloque limpio por `stdout`.
- **Alternativas consideradas**: Extraer el bloque con `awk`/`sed` directamente en YAML del workflow (descartado porque es frágil ante CRLF/secciones y no aprovecha el validador TDD existente).

### 2. Workflow `.github/workflows/release.yml` sobre `push` a `main`
- **Decisión**: Crear `.github/workflows/release.yml` con `permissions: contents: write`, `concurrency: release-main` y `actions/checkout@v4` con `fetch-depth: 0` (para tener todos los tags). El workflow lee `version` de `package.json`, comprueba `git rev-parse -q --verify "refs/tags/v${VERSION}"`: si existe, termina sin error; si no existe, ejecuta `node scripts/check-changelog.ts --release`, vuelca `node scripts/extract-release-notes.ts "${VERSION}"` a un archivo temporal y ejecuta `gh release create "v${VERSION}" --target "${GITHUB_SHA}" --title "HuchApp v${VERSION}" --notes-file ...` usando `GITHUB_TOKEN`.
- **Alternativas consideradas**: Usar una GitHub Action de terceros para crear releases (descartado porque `gh` ya viene preinstalado en `ubuntu-latest`, evita dependencias externas en supply chain y crea tag + release atómicamente).

### 3. Retirar `release: types: [published]` de `.github/workflows/pages.yml`
- **Decisión**: Mantener en `.github/workflows/pages.yml` únicamente `push: branches: [main]` y `workflow_dispatch:`. Como cada nueva versión entra a `main` por PR y dispara tanto `pages.yml` como `release.yml`, retirar `release:` evita un segundo despliegue redundante en GitHub Pages.

## Risks / Trade-offs

- **[Cambios internos en `main` sin subir versión]** → Al verificar la existencia previa del tag `vX.Y.Z`, el workflow actúa como *no-op* limpio y no falla.
- **[Tag creado manualmente antes de que corra el workflow]** → Misma protección idempotente: si el tag ya existe, el workflow informa y sale con éxito sin sobrescribir nada.
- **[Ausencia de `npm ci` en `release.yml`]** → Tanto `scripts/check-changelog.ts` como `scripts/extract-release-notes.ts` usan únicamente módulos nativos de Node 24 (`node:fs`, `node:path`) sin dependencias de `node_modules`, por lo que `release.yml` no necesita instalar paquetes y tarda solo unos segundos.
