# Spec Delta: pwa-offline-shell

## Purpose

Proporciona el contenedor base de aplicación web progresiva (PWA) instalable y operativa sin conexión en dispositivos Android y Windows, asegurando arranque fiable en modo offline y visibilidad clara del estado de conectividad.

## ADDED Requirements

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
