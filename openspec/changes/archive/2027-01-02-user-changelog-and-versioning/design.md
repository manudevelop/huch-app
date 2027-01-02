# Design

## Context

HuchApp es una PWA offline-first construida con Vite 8, React 19, TypeScript estricto, Tailwind CSS 4 y `vite-plugin-pwa` (Workbox `generateSW`, `autoUpdate`), desplegada con Cloudflare Workers Assets (`not_found_handling: "single-page-application"`) y GitHub Pages, sobre Node.js 24 (`"type": "module"`). Ver `proposal.md` para la motivación y el alcance funcional.

El proyecto ya sigue el patrón de páginas estáticas públicas en español (`/privacidad/` y `/condiciones/`), con soporte automático claro/oscuro (`prefers-color-scheme`) y exclusión explícita en `navigateFallbackDenylist` dentro de `src/app/pwaConfig.ts`. Actualmente `package.json` declara `"version": "0.1.0"`, no existe `CHANGELOG.md` y CI (`.github/workflows/ci.yml`) ejecuta `typecheck`, `test` y `build` sobre `develop` y `main`.

## Goals / Non-Goals

**Goals:**
- Mantener `CHANGELOG.md` como única fuente de verdad tanto para el proceso de release como para la página pública `/changelog/`, sin duplicar contenido ni añadir dependencias externas.
- Garantizar mediante lógica pura determinista (testeada con TDD) el parseo, validación anti-ruido interno, cálculo SemVer y consolidación de `[Unreleased]` antes de abrir la PR a `main`.
- Generar `/changelog/index.html` automáticamente en `vite build` y servirlo en `vite dev`, precacheado por Workbox y excluido del fallback SPA.
- Exponer la versión de `package.json` de forma sincronizada en la pestaña **Hogar** junto al enlace a `/changelog/`, además de enlazar `/changelog/` en el pie de página global.

**Non-Goals:**
- No automatizar commits, pushes, creación de PRs ni tags desde GitHub Actions.
- No introducir un router SPA cliente ni un parser genérico de Markdown de terceros.
- No mostrar `[Unreleased]` en la página `/changelog/` ni incluir datos técnicos de desarrollo.

## Decisions

### 1. Formato estricto de `CHANGELOG.md` orientado a usuarios finales
- **Decisión**: Adoptar una estructura inspirada en *Keep a Changelog* adaptada a usuarios finales en español:
  - Encabezado inicial `# Historial de cambios` y breve descripción.
  - Sección obligatoria `## [Unreleased]` siempre en primer lugar.
  - Versiones publicadas con formato `## [X.Y.Z] - YYYY-MM-DD` en orden SemVer estrictamente descendente.
  - Únicas subsecciones `###` permitidas:
    - `### Cambios importantes` (dispara salto **MAJOR**)
    - `### Novedades` (dispara salto **MINOR**)
    - `### Mejoras` (dispara salto **MINOR**)
    - `### Correcciones` (dispara salto **PATCH**)
  - Reglas de validación editorial: rechaza URLs a `/pull/`, `/issues/`, `/commit/`, `/compare/`, referencias tipo `#123` y hashes hexadecimales de commit (`\b[0-9a-f]{7,40}\b` fuera de contextos inocuos, p. ej. evitando falsos positivos).
- **Alternativas consideradas**: Generar el changelog desde Conventional Commits (descartado porque expone ruido técnico y requiere curación manual posterior para usuarios finales).

### 2. Núcleo puro en TypeScript + scripts CLI ligeros en Node 24
- **Decisión**: Implementar toda la lógica de dominio como funciones puras en `src/shared/changelog/`:
  - `changelogCore.ts`: parseo de `CHANGELOG.md`, validación de estructura y contenido (con modo normal y modo `--release`), inferencia/cálculo SemVer (`patch` / `minor` / `major`) y consolidación de `[Unreleased]` a `[X.Y.Z] - YYYY-MM-DD`.
  - `changelogHtml.ts`: renderizado HTML seguro (con escape HTML estricto y soporte mínimo para negritas `**...**` si se usan en entradas) de las versiones publicadas, replicando la identidad visual claro/oscuro de `/privacidad/` y `/condiciones/` y omitiendo siempre `[Unreleased]`.
  - Wrappers finos de E/S en `scripts/check-changelog.ts` y `scripts/release-changelog.ts` ejecutables directamente con `node` en Node 24 (soporte nativo de *type stripping*, sin dependencias extra), expuestos como `npm run changelog:check` y `npm run release`.
- **Alternativas consideradas**: Escribir lógica duplicada en `.mjs` fuera de `src/` (descartado porque quedaría fuera del chequeo estricto de `tsconfig.json` y duplicaría lógica con el plugin de Vite).

### 3. Generación de `/changelog/` mediante plugin de Vite + precacheo PWA
- **Decisión**: Añadir un pequeño plugin inline/local en `vite.config.ts`:
  - En `configureServer` (modo `dev`): intercepta `${basePath}changelog` y `${basePath}changelog/` y responde con el HTML generado leyendo `CHANGELOG.md` en caliente.
  - En `generateBundle` (modo `build`): emite `changelog/index.html` dentro de `dist/`.
  - En `src/app/pwaConfig.ts`: añadir `new RegExp('^' + escapedBase + 'changelog(?:/|$)')` a `navigateFallbackDenylist`. Como `workbox.globPatterns` ya incluye `**/*.html`, Workbox precachea `changelog/index.html` automáticamente para consulta offline.
- **Alternativas consideradas**: Commitear un `public/changelog/index.html` generado a mano o con `npm run release` (descartado para evitar archivos derivados duplicados en Git y posibles desincronizaciones con `CHANGELOG.md`).

### 4. Inyección de versión y acceso en UI
- **Decisión**:
  - Inyectar `__APP_VERSION__` desde `package.json` vía `define` en `vite.config.ts` (tipado en `src/vite-env.d.ts`) y exponerlo junto al constructor de URL `${base}changelog/` en `src/shared/changelog/appVersion.ts` (con fallback seguro para entornos de test).
  - Añadir la tarjeta compacta `AppVersionCard` al final de la pestaña **Hogar** en `src/app/App.tsx`, mostrando `HuchApp vX.Y.Z` y un enlace accesible **"Ver historial de cambios"** (`target="_blank"`, `rel="noopener noreferrer"`).
  - Incluir un enlace discreto **"Novedades"** (apuntando a `${base}changelog/`, `target="_blank"`, `rel="noopener noreferrer"`) en el pie de página global de `src/app/App.tsx`, respetando `BASE_URL` y sin provocar desbordamiento horizontal en móvil ni escritorio.

### 5. Puerta de calidad en CI según rama destino
- **Decisión**: Actualizar `.github/workflows/ci.yml` con dos comportamientos claros sobre el mismo script `npm run changelog:check`:
  - Siempre (PRs y pushes a `develop` o `main`): validar estructura y reglas editoriales de usuario final.
  - En PRs con `github.base_ref == 'main'` o pushes directos a `main`: ejecutar `npm run changelog:check -- --release` para exigir `[Unreleased]` vacío y `package.json.version === última versión en CHANGELOG.md`.
- **Alternativas consideradas**: Ejecutar el modo `--release` solo en `main` tras el merge (descartado porque permitiría fusionar una PR a `main` con `[Unreleased]` pendiente).

## Risks / Trade-offs

- **[Falsos positivos en detección de hashes hexadecimales]** → Limitar la regla de hashes a patrones reconocibles de commit (p. ej. tokens hexadecimales con al menos un dígito y longitud >= 7 que no sean colores CSS o importes) y cubrir casos límite en tests unitarios.
- **[Interacción con el cambio en curso `oauth-branding-and-legal-pages`]** → Ambos cambios añaden rutas estáticas en `src/app/pwaConfig.ts` y enlaces en el pie de página de `src/app/App.tsx`. Mitigación: estructurar el enlace al changelog mediante un helper propio y mantener la integración en el pie de página modular para que el merge en `develop` sea trivial independientemente del orden de fusión.
- **[Desincronización de `package-lock.json` al subir versión]** → El script `npm run release` actualizará tanto `package.json` como los campos raíz `version` y `packages[""].version` de `package-lock.json` de forma atómica, preservando el formato JSON original.
- **[Navegación a `/changelog/` en Cloudflare Workers Assets y GitHub Pages]** → Emitir `dist/changelog/index.html` y respetar `basePath` en los enlaces relativos del HTML (`../favicon.svg`, `../icons/icon-192.png`, `../`) garantiza que funcione tanto en la raíz (`https://huchapp.manudev.es/changelog/`) como bajo subruta (`/huch-app/changelog/`).

## Migration Plan

1. Integrar este slice en `develop` mediante PR (`feature/user-changelog-and-versioning`), inaugurando `CHANGELOG.md` con la versión inicial `0.1.0` (alineada con `package.json`) y `[Unreleased]` vacío.
2. En futuras features sobre `develop`, añadir entradas redactadas para usuarios finales bajo `[Unreleased]`.
3. Antes de abrir una PR hacia `main`, ejecutar `npm run release` (o `npm run release -- patch|minor|major`), revisar el diff de `CHANGELOG.md` y `package.json`, y abrir la PR a `main` donde CI verificará automáticamente el estado consolidado.
