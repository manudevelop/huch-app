# Proposal

## Why

Para publicar la pantalla de consentimiento OAuth 2.0 de Google Drive en producción, Google Auth Platform exige completar la información de marca con enlaces públicos y verificables a la **Política de privacidad** y a las **Condiciones del servicio** dentro de un dominio autorizado. Dado que la landing de HuchApp ya está publicada en `https://manudev.es/huchapp/` y la aplicación PWA vive en `https://huchapp.manudev.es/` (ambas bajo el dominio raíz `manudev.es`), necesitamos publicar ambas páginas legales directamente desde HuchApp y enlazarlas de forma accesible en la interfaz.

## What Changes

- **Páginas legales estáticas públicas**: se añaden `public/privacidad/index.html` (`/privacidad`) y `public/condiciones/index.html` (`/condiciones`) en español, accesibles públicamente sin autenticación ni ejecución de JavaScript/SQLite WASM, alineadas con la identidad visual de HuchApp (`docs/design-system.md`), con soporte automático de modo claro/oscuro, datos oficiales de titularidad (`Manuel David Ruiz Rubio`, `manolo.developer@gmail.com`) y declaración explícita del modelo local-first, cifrado E2E y cumplimiento de la *Google API Services User Data Policy* (*Limited Use*).
- **Rutas legales preservadas en la PWA**: se configura `navigateFallbackDenylist` en el Service Worker (`src/app/pwaConfig.ts`) para que las rutas `/api/`, `/privacidad` y `/condiciones` (respetando `basePath`) no sean interceptadas por el fallback SPA hacia `index.html`.
- **Enlaces legales y de marca en la interfaz**:
  - Se añade un pie de página discreto y accesible en `src/app/App.tsx` (visible en onboarding, acceso por PIN y sesión activa) con enlaces a la Política de privacidad, las Condiciones del servicio y la landing `https://manudev.es/huchapp/`, abiertos en nueva pestaña para no interrumpir flujos ni perder estado local.
  - Se añade un aviso con enlace directo a la Política de privacidad y a las Condiciones del servicio en las vistas de conexión a Google Drive (`DriveSyncCard` y `JoinHouseholdDriveCard`).
- **Guía de información de marca en documentación**: se actualiza `README.md` con los valores exactos de configuración de marca en Google Auth Platform (dominio autorizado `manudev.es`, página principal, URLs legales, correo de soporte y logotipo).

### Fuera de alcance

- No se modifica el repositorio externo de la landing `https://manudev.es/huchapp/` (solo se documenta el recordatorio de incluir allí enlaces visibles hacia `/privacidad` y `/condiciones`).
- No se modifica el flujo OAuth, las Cloudflare Worker Functions (`/api/auth/google/*`) ni el scope actual de Google Drive (`https://www.googleapis.com/auth/drive`).
- No se añade un router SPA cliente ni dependencias externas adicionales.
- No se traducen los textos legales a otros idiomas en este slice (idioma español coherente con la aplicación).

## Capabilities

### New Capabilities
- `legal-and-branding-pages`: Publicación de las páginas públicas estáticas de Política de privacidad (`/privacidad`) y Condiciones del servicio (`/condiciones`) de HuchApp y su acceso directo desde la interfaz de la aplicación y los flujos de conexión a Google Drive.

### Modified Capabilities
- `pwa-offline-shell`: Se amplía la configuración del shell PWA para excluir las rutas estáticas legales (`/privacidad`, `/condiciones`) y de API (`/api/`) del `navigateFallback` del Service Worker y exponer un pie de página legal accesible sin provocar desbordamiento horizontal.

## Impact

- **Páginas estáticas públicas**: `public/privacidad/index.html`, `public/condiciones/index.html`.
- **Configuración PWA**: `src/app/pwaConfig.ts` y `src/app/pwaConfig.test.ts`.
- **Interfaz de usuario**: `src/app/App.tsx`, `src/features/sync/DriveSyncCard.tsx`, `src/features/sync/JoinHouseholdDriveCard.tsx` y sus pruebas (`App.test.tsx`, `DriveSyncCard.test.tsx`, `JoinHouseholdDriveCard.test.tsx`), además de pruebas unitarias para validar los documentos legales estáticos.
- **Documentación**: `README.md` (bloque de configuración de Información de marca / Google Auth Platform).
