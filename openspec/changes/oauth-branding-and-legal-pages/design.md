# Design

## Context

HuchApp se despliega como PWA en `https://huchapp.manudev.es/` mediante Cloudflare Workers con activos estáticos (`wrangler.jsonc`, `assets.directory: "./dist"`, `not_found_handling: "single-page-application"`, `run_worker_first: ["/api/*"]`), y cuenta con una landing externa en `https://manudev.es/huchapp/`. Ambos comparten el dominio raíz autorizado `manudev.es` en Google Auth Platform. Véase `proposal.md` para la motivación y el alcance.

Actualmente:
- `src/app/pwaConfig.ts` configura `workbox.navigateFallback: "${base}index.html"` sin `navigateFallbackDenylist`.
- Los tokens visuales oficiales y los iconos (`public/favicon.svg`, `public/icons/icon-192.png`, `public/icons/icon-512.png`) están documentados en `docs/design-system.md`.
- `src/app/App.tsx`, `src/features/sync/DriveSyncCard.tsx` y `src/features/sync/JoinHouseholdDriveCard.tsx` ya soportan modo claro/oscuro (`dark:*`) pero no incluyen enlaces legales ni de marca.

## Goals / Non-Goals

**Goals:**
- Servir `/privacidad` y `/condiciones` como documentos HTML estáticos autocontenidos directamente desde `dist/` (copiados desde `public/`), sin depender de React, JS ni SQLite WASM/OPFS.
- Garantizar compatibilidad con Cloudflare Workers Static Assets (`not_found_handling: "single-page-application"`), con el Service Worker de Workbox y con despliegues bajo subruta (`VITE_BASE_PATH`).
- Mantener coherencia visual con el sistema de diseño oficial de HuchApp (`#0f766e`, `#14b8a6`, `#fbbf24`, soporte automático claro/oscuro por `prefers-color-scheme`) en móvil Android y escritorio Windows.
- Exponer enlaces accesibles en la UI sin interrumpir flujos activos (apertura en nueva pestaña con `rel="noopener noreferrer"`).

**Non-Goals:**
- Introducir un router SPA (`react-router`, etc.) o compilación multipágina compleja en Vite si no es necesaria.
- Alterar el comportamiento de `functions/worker.ts` ni los endpoints `/api/auth/google/*`.
- Generar o desplegar contenido en el repositorio externo de `manudev.es/huchapp/`.

## Decisions

### 1. Documentos HTML estáticos en `public/privacidad/index.html` y `public/condiciones/index.html`
- **Decisión**: Colocar cada página legal como `index.html` dentro de su directorio en `public/` (`public/privacidad/index.html` y `public/condiciones/index.html`), con CSS ligero embebido (`<style>`) usando los tokens de `docs/design-system.md` y `@media (prefers-color-scheme: dark)`.
- **Motivo**:
  - Cloudflare Workers Static Assets resuelve automáticamente `/privacidad` y `/privacidad/` al archivo `dist/privacidad/index.html` con código HTTP `200` (antes de aplicar `not_found_handling: "single-page-application"`).
  - Los revisores y crawlers automatizados de Google Auth Platform reciben el contenido completo en la primera respuesta HTML sin necesitar ejecución de JS ni inicializar OPFS/SQLite.
  - Al ser archivos estáticos bajo `public/`, Vite los copia tal cual a `dist/` y Workbox los precachea mediante `globPatterns: ['**/*.{js,css,html,ico,png,svg,wasm}']`, manteniéndolos legibles incluso sin conexión.
  - Las referencias internas dentro de las páginas legales usan rutas relativas (`../favicon.svg`, `../icons/icon-192.png`, `../`, `../condiciones/`, `../privacidad/`) para funcionar tanto en `https://huchapp.manudev.es/` como en despliegues con subruta (`VITE_BASE_PATH`).
- **Alternativas descartadas**:
  - *Rutas renderizadas dentro de la SPA React*: más frágiles ante crawlers de verificación OAuth sin JS y exigirían cortocircuitar el arranque de `servicesFactory()` / OPFS en `App.tsx`.
  - *Alojar las páginas legales en el repo externo `manudev.es`*: desacopla el texto legal del código que define el cifrado, almacenamiento y scopes de Google Drive, aumentando el riesgo de desincronización.

### 2. Exclusión explícita en `workbox.navigateFallbackDenylist`
- **Decisión**: En `src/app/pwaConfig.ts`, calcular `navigateFallbackDenylist` a partir de `base` normalizado escapando caracteres especiales de expresión regular:
  - `new RegExp('^' + escapedBase + 'api(?:/|$)')`
  - `new RegExp('^' + escapedBase + 'privacidad(?:/|$)')`
  - `new RegExp('^' + escapedBase + 'condiciones(?:/|$)')`
- **Motivo**: Sin `navigateFallbackDenylist`, cuando un usuario con la PWA instalada navega a `/privacidad` o `/condiciones`, Workbox intercepta la petición de navegación y devuelve `index.html` del shell SPA en lugar del documento legal estático. Con la lista de exclusión, la navegación resuelve el HTML estático real.

### 3. Helper centralizado de URLs legales y de marca (`src/shared/legal/legalLinks.ts`)
- **Decisión**: Centralizar en un módulo pequeño y testeable las constantes de marca y una función pura `getLegalLinks(baseUrl?: string)` que devuelva:
  - `landingUrl`: `'https://manudev.es/huchapp/'`
  - `privacyUrl`: `${normalizedBase}privacidad/`
  - `termsUrl`: `${normalizedBase}condiciones/`
  - `supportEmail`: `'manolo.developer@gmail.com'`
- **Motivo**: Evita duplicar rutas entre `App.tsx`, `DriveSyncCard.tsx` y `JoinHouseholdDriveCard.tsx`, garantiza coherencia con `import.meta.env.BASE_URL` y facilita las pruebas unitarias.

### 4. Ubicación de enlaces en la UI
- **Decisión**:
  - Pie de página semántico (`<footer>` con `<nav aria-label="Enlaces legales y de marca">`) al final del contenedor principal de `App.tsx`, visible en todos los estados (onboarding, acceso por PIN y sesión activa) y con margen inferior compatible con el FAB móvil (`pb-24` en móvil, `sm:pb-8` en escritorio).
  - Nota compacta con enlaces directos a Política de privacidad y Condiciones del servicio en `DriveSyncCard.tsx` (estado desconectado / cabecera de tarjeta) y `JoinHouseholdDriveCard.tsx` (estado desconectado), abiertos en nueva pestaña (`target="_blank" rel="noopener noreferrer"`).
- **Motivo**: Cumple con la transparencia esperada durante el consentimiento OAuth y evita que el usuario pierda datos de un formulario o sesión en memoria al consultar el texto legal.

## Risks / Trade-offs

- **Desalineación con la landing externa (`https://manudev.es/huchapp/`)** → Google verifica que la página principal configurada en Branding enlace a la Política de privacidad. Mitigación: documentar explícitamente en `README.md` el checklist de Google Auth Platform incluyendo el enlace obligatorio desde `https://manudev.es/huchapp/` hacia `https://huchapp.manudev.es/privacidad` y `https://huchapp.manudev.es/condiciones`.
- **Diferencias entre `/privacidad` (sin barra final) y `/privacidad/` (con barra final) en Workbox / Cloudflare** → Mitigación: usar patrones `(?:/|$)` en `navigateFallbackDenylist` y enlazar siempre con la forma canónica con barra final (`privacidad/`, `condiciones/`) desde la app, mientras Cloudflare Workers resuelve ambas variantes a `index.html`.
- **Alcance OAuth restringido (`auth/drive`) en verificación pública** → Este cambio habilita la información de marca necesaria para publicar la pantalla OAuth, pero no cambia el scope `https://www.googleapis.com/auth/drive`. Mitigación: dejar documentado en `README.md` la diferencia entre publicar en Producción con información de marca y someter un scope restringido a verificación pública (CASA).

## Migration Plan

1. Desplegar mediante PR a `develop` (y posterior release a `main` / Cloudflare Workers).
2. Verificar en producción que `https://huchapp.manudev.es/privacidad` y `https://huchapp.manudev.es/condiciones` devuelven HTTP `200` con HTML estático sin cargar la SPA.
3. Añadir en la landing `https://manudev.es/huchapp/` los enlaces visibles a `https://huchapp.manudev.es/privacidad` y `https://huchapp.manudev.es/condiciones`.
4. Rellenar la sección **Branding** de Google Auth Platform con los valores documentados en `README.md` y verificar el dominio `manudev.es`.
5. *Rollback*: revertir el PR elimina las páginas estáticas, enlaces y exclusiones de Workbox sin afectar a la base de datos SQLite ni al motor de sincronización.
