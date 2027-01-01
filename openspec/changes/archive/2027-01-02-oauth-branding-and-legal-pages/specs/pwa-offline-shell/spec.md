# pwa-offline-shell Specification Delta

## ADDED Requirements

### Requirement: Exclusión de rutas estáticas legales y de API del fallback SPA del Service Worker
La configuración del Service Worker SHALL excluir las rutas `/api/`, `/privacidad` y `/condiciones` (respetando la ruta base de despliegue) del `navigateFallback` hacia `index.html`, de modo que la navegación directa a las páginas legales estáticas o a los endpoints de API nunca sea sustituida por el shell SPA principal.

#### Scenario: Navegación a páginas legales con el Service Worker activo en raíz
- **WHEN** la aplicación se compila para la raíz (`/`) y el Service Worker evalúa una navegación hacia `/privacidad`, `/privacidad/`, `/condiciones`, `/condiciones/` o `/api/auth/google/exchange`
- **THEN** `navigateFallbackDenylist` excluye dichas rutas del fallback hacia `/index.html` y permite servir el documento estático o la respuesta del Worker correspondiente

#### Scenario: Adaptación de las exclusiones en despliegues bajo subruta
- **WHEN** la aplicación se compila con una ruta base personalizada (por ejemplo `/huch-app/`)
- **THEN** las reglas de `navigateFallbackDenylist` respetan el prefijo de ruta base para `/privacidad`, `/condiciones` y `/api/`
