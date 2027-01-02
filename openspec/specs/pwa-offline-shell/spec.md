# pwa-offline-shell Specification

## Purpose

Proporciona el contenedor base de aplicación web progresiva (PWA) instalable y operativa sin conexión en dispositivos Android y Windows, asegurando arranque fiable en modo offline y visibilidad clara del estado de conectividad.

## Requirements

### Requirement: Instalabilidad PWA en Android y Windows
La aplicación SHALL exponer un manifiesto web válido con nombre, modo de visualización independiente (`standalone`), colores de tema e iconos requeridos para permitir su instalación como aplicación en Android y Windows.

#### Scenario: Consulta de metadatos de instalación
- **WHEN** un navegador compatible en Android o Windows carga la aplicación
- **THEN** la aplicación publica un manifiesto web válido enlazado desde el documento principal con icono instalable y modo `standalone`

### Requirement: Apertura y funcionamiento offline del shell
La aplicación SHALL registrar un Service Worker que precachee los activos estáticos del shell de la aplicación para permitir abrir y renderizar la interfaz sin conexión a internet tras la primera carga.

#### Scenario: Arranque sin conexión tras primera visita
- **WHEN** el usuario abre la aplicación previamente visitada mientras el dispositivo no tiene acceso a red
- **THEN** el Service Worker sirve los activos cacheados y la aplicación renderiza el shell inicial sin errores de red

### Requirement: Indicador reactivo de estado de conectividad
La aplicación SHALL mostrar el estado actual de conectividad del dispositivo (en línea o sin conexión) y actualizarlo automáticamente cuando el estado de la red cambia.

#### Scenario: Arranque con conexión activa
- **WHEN** la aplicación se renderiza con conectividad de red disponible
- **THEN** la interfaz muestra el estado en línea

#### Scenario: Transición a modo sin conexión
- **WHEN** el dispositivo pierde conectividad de red mientras la aplicación está abierta
- **THEN** la interfaz actualiza el indicador a modo sin conexión sin recargar ni bloquear la aplicación

#### Scenario: Recuperación de conectividad
- **WHEN** el dispositivo recupera la conectividad de red tras haber estado sin conexión
- **THEN** la interfaz actualiza el indicador nuevamente a estado en línea

### Requirement: Diseño responsive mobile-first para Android y Windows
La aplicación SHALL presentar un diseño adaptable que sea legible y utilizable tanto en pantallas móviles estrechas (Android) como en ventanas de escritorio (Windows) sin desbordamiento horizontal.

#### Scenario: Renderizado en pantalla móvil y escritorio
- **WHEN** el usuario accede al shell inicial desde un viewport móvil o de escritorio
- **THEN** el contenido principal se muestra estructurado, accesible y sin scroll horizontal no deseado

### Requirement: Barra superior siempre fija durante el desplazamiento
La aplicación SHALL mantener visible y fija en la parte superior del viewport la barra de cabecera (identidad, controles de sesión/ajustes y estado de conectividad) junto con la barra de navegación por pestañas mientras el usuario desplaza el contenido principal, tanto en pantallas móviles (Android) como de escritorio (Windows), sin provocar desbordamiento horizontal ni solapar diálogos modales abiertos.

#### Scenario: Desplazamiento vertical en móvil y escritorio con sesión activa
- **WHEN** un usuario autenticado desplaza verticalmente el contenido de cualquier sección de la aplicación en un viewport móvil o de escritorio
- **THEN** la barra superior y las pestañas de navegación permanecen ancladas en la parte superior sin scroll horizontal no deseado

#### Scenario: Interacción con modales sobre la barra fija
- **WHEN** el usuario abre un diálogo modal o de confirmación mientras la barra superior está fija
- **THEN** el modal y su fondo cubren visualmente la barra superior y capturan la interacción sin interferencias

#### Scenario: Cabecera compacta en pantallas móviles estrechas
- **WHEN** el usuario accede con sesión activa desde una pantalla móvil estrecha
- **THEN** los controles de la barra superior (ajustes de usuario, cambio de usuario e indicador de conectividad) se muestran de forma compacta y accesible sin desbordar horizontalmente

### Requirement: Adaptación dinámica del color de tema del navegador
La aplicación SHALL sincronizar dinámicamente el metadato de color de tema del documento (`theme-color`) con el tema visual efectivo (claro u oscuro) para mantener coherencia visual con la barra de estado y de título en Android y Windows.

#### Scenario: Cambio entre tema efectivo claro y oscuro
- **WHEN** el tema visual efectivo de la aplicación cambia entre claro y oscuro
- **THEN** el metadato `theme-color` del documento se actualiza al color correspondiente al tema activo

### Requirement: Exclusión de rutas estáticas legales y de API del fallback SPA del Service Worker
La configuración del Service Worker SHALL excluir las rutas `/api/`, `/privacidad` y `/condiciones` (respetando la ruta base de despliegue) del `navigateFallback` hacia `index.html`, de modo que la navegación directa a las páginas legales estáticas o a los endpoints de API nunca sea sustituida por el shell SPA principal.

#### Scenario: Navegación a páginas legales con el Service Worker activo en raíz
- **WHEN** la aplicación se compila para la raíz (`/`) y el Service Worker evalúa una navegación hacia `/privacidad`, `/privacidad/`, `/condiciones`, `/condiciones/` o `/api/auth/google/exchange`
- **THEN** `navigateFallbackDenylist` excluye dichas rutas del fallback hacia `/index.html` y permite servir el documento estático o la respuesta del Worker correspondiente

#### Scenario: Adaptación de las exclusiones en despliegues bajo subruta
- **WHEN** la aplicación se compila con una ruta base personalizada (por ejemplo `/huch-app/`)
- **THEN** las reglas de `navigateFallbackDenylist` respetan el prefijo de ruta base para `/privacidad`, `/condiciones` y `/api/`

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
