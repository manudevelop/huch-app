# Tasks

## 1. Preparación Git Flow

- [x] 1.1 Crear el GitHub Issue para `oauth-branding-and-legal-pages` y crear la rama `feature/oauth-branding-and-legal-pages` desde `develop` actualizada; verificar con `git branch --show-current` que la rama activa es `feature/oauth-branding-and-legal-pages`.

## 2. Helper de enlaces legales y configuración PWA (`navigateFallbackDenylist`)

- [x] 2.1 Escribir primero las pruebas unitarias fallidas en `src/shared/legal/legalLinks.test.ts` (resolución de URLs legales y de marca en raíz `/` y con subruta `VITE_BASE_PATH`) y en `src/app/pwaConfig.test.ts` (exclusión de `/api/`, `/privacidad` y `/condiciones` en `workbox.navigateFallbackDenylist` tanto en `/` como en subruta), verificando que fallan con `npm test`.
- [x] 2.2 Implementar `src/shared/legal/legalLinks.ts` y actualizar `src/app/pwaConfig.ts` con `navigateFallbackDenylist` adaptado a `basePath`; verificar que `npm test` pasa para `legalLinks.test.ts` y `pwaConfig.test.ts`.

## 3. Páginas públicas estáticas de Privacidad y Condiciones

- [x] 3.1 Escribir primero pruebas fallidas en `src/shared/legal/legalPages.test.ts` que verifiquen la existencia y contenido obligatorio de `public/privacidad/index.html` y `public/condiciones/index.html` (HTML válido en español, titular `Manuel David Ruiz Rubio`, correo `manolo.developer@gmail.com`, almacenamiento local SQLite/OPFS, cifrado E2E, Functions sin estado, cláusula *Google API Services User Data Policy* / *Limited Use*, revocación de acceso, responsabilidad sobre clave maestra y enlaces relativos/externos a `https://manudev.es/huchapp/`), confirmando fallo inicial con `npm test`.
- [x] 3.2 Crear `public/privacidad/index.html` y `public/condiciones/index.html` con diseño responsive y soporte claro/oscuro alineado con `docs/design-system.md` (sin dependencias JS); verificar que `src/shared/legal/legalPages.test.ts` pasa y que `npm run build` copia ambos documentos a `dist/privacidad/index.html` y `dist/condiciones/index.html`.

## 4. Enlaces legales y de marca en la interfaz y documentación

- [x] 4.1 Escribir primero pruebas fallidas en `src/app/App.test.tsx`, `src/features/sync/DriveSyncCard.test.tsx` y `src/features/sync/JoinHouseholdDriveCard.test.tsx` comprobando la presencia de enlaces accesibles (`target="_blank"` y `rel="noopener noreferrer"`) a Política de privacidad, Condiciones del servicio y `https://manudev.es/huchapp/` en el pie de página (onboarding, login PIN y sesión activa) y en los flujos de conexión con Google Drive; verificar fallo inicial con `npm test`.
- [x] 4.2 Añadir el pie de página legal en `src/app/App.tsx` (sin desbordamiento horizontal y respetando el margen inferior del FAB móvil) y los enlaces legales contextuales en `src/features/sync/DriveSyncCard.tsx` y `src/features/sync/JoinHouseholdDriveCard.tsx`; verificar que pasan las pruebas de los tres componentes con `npm test`.
- [x] 4.3 Actualizar `README.md` con la guía de configuración de **Información de marca (Branding)** en Google Auth Platform (dominio autorizado `manudev.es`, página principal `https://manudev.es/huchapp/`, `/privacidad`, `/condiciones`, correo `manolo.developer@gmail.com`, logotipo `public/icons/icon-192.png`, recordatorio de enlace desde la landing y nota sobre el scope restringido `auth/drive`); verificar revisando que las URLs documentadas coinciden con `src/shared/legal/legalLinks.ts`.

## 5. Verificación integral y entrega por PR

- [x] 5.1 Ejecutar la validación completa local (`npm test`, `npm run typecheck` y `npm run build`) y comprobar que no existen errores ni regresiones y que `dist/privacidad/index.html` y `dist/condiciones/index.html` están generados.
- [x] 5.2 Hacer commit de los cambios en `feature/oauth-branding-and-legal-pages`, subir la rama y abrir Pull Request hacia `develop` enlazado al Issue (`Closes #<n>`) verificando que los checks de GitHub Actions CI pasan en verde.
