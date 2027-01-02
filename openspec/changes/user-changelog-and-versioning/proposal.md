# Proposal

## Why

HuchApp ya cuenta con funcionalidades maduras para uso diario en el hogar, pero carece de un historial de cambios comprensible para los usuarios finales, de un proceso estructurado para versionar cada publicación en `main` con SemVer y de una forma visible en la interfaz de consultar qué versión está instalada y qué ha cambiado. Necesitamos ofrecer un changelog pensado exclusivamente para las personas usuarias —sin jerga técnica ni enlaces a PRs— garantizando además que ninguna versión llegue a `main` con entradas pendientes sin consolidar.

## What Changes

- **Historial de cambios orientado a usuarios finales (`CHANGELOG.md`)**: se crea `CHANGELOG.md` en la raíz del repositorio como única fuente de verdad en español, con secciones comprensibles (`Cambios importantes`, `Novedades`, `Mejoras` y `Correcciones`), estrenado con la versión inicial `0.1.0` (resumen funcional de lo ya disponible en HuchApp) y una sección `[Unreleased]` vacía lista para futuros cambios.
- **Consolidación previa al merge con SemVer (`npm run release`)**: se añade un script determinista que valida el formato y la ausencia de información interna de desarrollo (enlaces a PRs, issues, commits o hashes), calcula automáticamente el salto SemVer a partir de las secciones presentes en `[Unreleased]` (con posibilidad de indicar `patch`, `minor` o `major` manualmente), mueve `[Unreleased]` a `[X.Y.Z] - YYYY-MM-DD`, deja `[Unreleased]` vacío y sincroniza `package.json` y `package-lock.json`.
- **Validación automática en CI para PRs hacia `main`**: se amplía el flujo de integración continua para que cualquier Pull Request dirigida a `main` valide que `[Unreleased]` esté vacío, que la versión de `package.json` coincida con la última versión publicada en `CHANGELOG.md` y que el archivo no contenga referencias técnicas ni enlaces a PRs.
- **Página pública estática `/changelog/`**: se genera automáticamente `dist/changelog/index.html` a partir de `CHANGELOG.md` durante el build (y se sirve en `/changelog/` en desarrollo local), con estética coherente con `/privacidad/` y `/condiciones/`, soporte automático de modo claro/oscuro, mostrando únicamente versiones publicadas (nunca `[Unreleased]`), excluida del fallback SPA del Service Worker y precacheada por Workbox para consulta sin conexión.
- **Versión visible y accesos en la interfaz de HuchApp**:
  - Se inyecta la versión de `package.json` en tiempo de compilación para mostrarla en la pestaña **Hogar** mediante una tarjeta compacta ("Acerca de HuchApp") con la versión actual (`vX.Y.Z`) y enlace directo a `/changelog/`.
  - Se añade el enlace directo a `/changelog/` también en el pie de página discreto global de la aplicación (junto a los enlaces legales, respetando `BASE_URL` y abriéndose en nueva pestaña para no interrumpir flujos ni perder estado local).

### Fuera de alcance

- Automatización de commits, creación de Pull Requests o creación de tags/GitHub Releases desde GitHub Actions tras el merge a `main`.
- Avisos emergentes o banners in-app de "nueva versión disponible / novedades" tras una actualización del Service Worker.
- Traducción del historial de cambios a otros idiomas (se mantiene en español, coherente con la aplicación).
- Modificaciones en el repositorio externo de la landing `https://manudev.es/huchapp/`.
- Incorporación de librerías externas de parseo de Markdown o generadores basados en mensajes de commit.

## Capabilities

### New Capabilities
- `user-changelog`: Gestión del historial de cambios orientado a usuarios finales (`CHANGELOG.md`), consolidación previa al merge con cálculo SemVer y validación editorial anti-ruido interno, publicación de la página estática `/changelog/` y visualización de la versión instalada junto a su enlace en la interfaz de HuchApp.

### Modified Capabilities
- `ci-quality-gate`: Se amplía la puerta de calidad en Pull Requests dirigidas a `main` para exigir un changelog consolidado (sin entradas en `[Unreleased]`), coherente con la versión de `package.json` y libre de información interna de desarrollo.
- `pwa-offline-shell`: Se amplía la configuración del shell PWA para excluir la ruta estática `/changelog/` (respetando `basePath`) del `navigateFallback` del Service Worker y exponer el enlace al historial de cambios desde el pie de página accesible de la aplicación.

## Impact

- **Raíz y versionado**: `CHANGELOG.md`, `package.json`, `package-lock.json`, scripts de validación y consolidación (`scripts/changelog-core.mjs`, `scripts/release-changelog.mjs`, `scripts/check-changelog.mjs` o equivalentes en TypeScript/ESM).
- **Build y PWA**: `vite.config.ts` (inyección de versión y plugin generador de `/changelog/index.html`), `src/app/pwaConfig.ts` (`navigateFallbackDenylist`), `src/vite-env.d.ts`.
- **Interfaz de usuario**: nuevo componente compacto de información de versión para la pestaña **Hogar**, enlace al changelog en el pie de página global de `src/app/App.tsx` y utilidades compartidas de rutas públicas.
- **Integración continua**: `.github/workflows/ci.yml` (paso de verificación de changelog/versión en PRs hacia `main`).
- **Documentación**: actualización de `README.md` documentando cómo redactar entradas de usuario en `[Unreleased]` y cómo preparar una publicación a `main` con `npm run release`.
