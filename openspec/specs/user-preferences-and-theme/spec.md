# user-preferences-and-theme Specification

## Purpose

Gestiona las preferencias personales locales por usuario y dispositivo accesibles desde la cabecera de la aplicación, permitiendo configurar y aplicar de forma reactiva el tema visual (sistema, claro u oscuro) en toda la interfaz sin afectar a otros convivientes.

## Requirements

### Requirement: Acceso a ajustes personales desde la cabecera fija
Mientras existe una sesión activa, la aplicación SHALL ofrecer en la barra superior fija un control accesible para abrir el diálogo de ajustes personales del miembro autenticado, manteniendo igualmente accesible la acción directa de cambio de usuario.

#### Scenario: Apertura y cierre del diálogo de ajustes del usuario activo
- **WHEN** un miembro autenticado activa el control de ajustes personales en la cabecera fija
- **THEN** la aplicación abre un diálogo modal identificado con el nombre del usuario activo que puede cerrarse mediante botón, tecla `Escape` o clic fuera del diálogo

#### Scenario: Ocultación del acceso a ajustes sin sesión iniciada
- **WHEN** no hay ningún miembro autenticado (en onboarding o pantalla de acceso por PIN)
- **THEN** la barra superior no muestra el acceso a ajustes personales de usuario

### Requirement: Selección de preferencia de tema por usuario y dispositivo
Dentro de sus ajustes personales, el usuario autenticado SHALL poder elegir su preferencia de apariencia entre tres modos (`Sistema`, `Claro` y `Oscuro`), siendo `Sistema` el valor por defecto cuando el usuario aún no ha guardado una preferencia en el dispositivo.

#### Scenario: Cambio inmediato de tema desde ajustes
- **WHEN** el usuario autenticado selecciona `Oscuro` o `Claro` en su diálogo de ajustes personales
- **THEN** toda la interfaz actualiza de inmediato su paleta visual al tema seleccionado y el cambio persiste al recargar la aplicación en ese dispositivo

#### Scenario: Seguimiento reactivo del tema del sistema operativo
- **WHEN** el usuario tiene seleccionada la preferencia `Sistema` y el sistema operativo cambia entre modo claro y oscuro
- **THEN** la interfaz actualiza automáticamente su tema visual efectivo para coincidir con el sistema operativo

### Requirement: Aislamiento de preferencias por perfil y comportamiento sin sesión
El sistema SHALL almacenar las preferencias de tema de forma independiente para cada usuario en el dispositivo local y aplicar automáticamente el tema del sistema operativo cuando no exista una sesión activa, sin sincronizar ni compartir la elección de tema con otros miembros del hogar.

#### Scenario: Cambio entre convivientes con preferencias distintas en el mismo dispositivo
- **WHEN** el usuario A configura `Oscuro` en el dispositivo, cierra su sesión y entra el usuario B con preferencia `Claro` (o `Sistema`)
- **THEN** la aplicación aplica de inmediato la preferencia del usuario B y, al volver a iniciar sesión el usuario A, restaura automáticamente el modo `Oscuro`

#### Scenario: Pantalla de acceso por PIN y arranque sin sesión
- **WHEN** la aplicación arranca sin sesión iniciada o un usuario cierra sesión para volver al selector de perfiles por PIN
- **THEN** la interfaz muestra el tema correspondiente a la preferencia del sistema operativo del dispositivo sin imponer la preferencia manual del usuario anterior

### Requirement: Cobertura visual y contraste en modo claro y oscuro
Todos los paneles, formularios, tarjetas, controles de entrada, avisos, etiquetas de estado, diálogos modales y confirmaciones SHALL mantener legibilidad, jerarquía visual y contraste adecuado tanto en modo claro como en modo oscuro.

#### Scenario: Navegación completa en modo oscuro
- **WHEN** un usuario con tema efectivo oscuro recorre las secciones de Movimientos, Pendientes, Presupuestos, Cuentas, Categorías y Hogar y abre sus formularios modales o confirmaciones
- **THEN** todas las superficies, textos, bordes, campos de formulario y botones se renderizan con la paleta oscura coherente y legible
