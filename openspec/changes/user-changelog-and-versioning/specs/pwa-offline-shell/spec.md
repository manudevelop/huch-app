# Spec Delta

## ADDED Requirements

### Requirement: Preservación de la ruta estática /changelog/ en el Service Worker
La configuración del Service Worker SHALL excluir la ruta estática `/changelog/` (respetando la ruta base de despliegue configurada) del fallback de navegación SPA (`navigateFallbackDenylist`), manteniendo su precacheo como recurso HTML estático para consulta sin conexión.

#### Scenario: Navegación directa a /changelog/ con Service Worker activo
- **WHEN** un usuario accede a `/changelog/` o `<basePath>changelog/` en una PWA instalada o con Service Worker registrado
- **THEN** el Service Worker no redirige la petición al `index.html` de la SPA y sirve la página estática del historial de cambios

### Requirement: Enlace al historial de cambios en el pie de página de la aplicación
El shell de la aplicación SHALL mostrar un enlace accesible al historial de cambios (`/changelog/`) en el pie de página discreto (visible en onboarding, acceso por PIN y sesión activa), respetando la ruta base de despliegue, abriendo en nueva pestaña sin interrumpir el estado local y sin provocar desbordamiento horizontal.

#### Scenario: Acceso al changelog desde el pie de página en móvil y escritorio
- **WHEN** el usuario visualiza cualquier vista principal de la aplicación (onboarding, selector por PIN o sesión activa) en un viewport móvil o de escritorio
- **THEN** el pie de página muestra un enlace accesible hacia `<basePath>changelog/` con `target="_blank"` y `rel="noopener noreferrer"` sin generar scroll horizontal
