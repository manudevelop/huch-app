# Spec Delta

## ADDED Requirements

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
