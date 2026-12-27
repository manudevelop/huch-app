# Spec Delta: member-pin-auth

## Purpose

Gestiona los convivientes del hogar y su identificación local mediante PIN numérico de 4 a 6 dígitos, permitiendo acceso rápido por perfil, cambio inmediato de usuario y administración segura del ciclo de vida de cada miembro.

## ADDED Requirements

### Requirement: Validación y almacenamiento seguro del PIN
El sistema SHALL aceptar únicamente PINs compuestos por entre 4 y 6 dígitos numéricos y almacenarlos exclusivamente como un hash criptográfico derivado con sal aleatoria única por miembro, nunca en texto plano.

#### Scenario: Rechazo de PIN con formato inválido
- **WHEN** se intenta registrar o actualizar un miembro con un PIN de menos de 4 dígitos, más de 6 dígitos o con caracteres no numéricos
- **THEN** el sistema rechaza la operación con un mensaje de validación claro y no modifica la base de datos

#### Scenario: Almacenamiento derivado del PIN
- **WHEN** se crea o actualiza el PIN de un miembro con un valor válido
- **THEN** el registro guardado contiene una sal aleatoria y el hash derivado, sin almacenar el PIN original en claro

### Requirement: Inicio de sesión por perfil y PIN
Cuando el hogar ya está configurado y no hay una sesión activa, la aplicación SHALL mostrar los miembros activos del hogar y requerir la selección de un perfil junto con su PIN correcto para desbloquear la sesión.

#### Scenario: Desbloqueo exitoso con PIN válido
- **WHEN** un usuario selecciona un miembro activo e introduce su PIN correcto
- **THEN** la aplicación establece a ese miembro como usuario activo de la sesión y muestra la vista principal del hogar

#### Scenario: Intento fallido con PIN incorrecto
- **WHEN** un usuario selecciona un miembro activo e introduce un PIN incorrecto
- **THEN** la aplicación mantiene la sesión bloqueada, muestra un error de PIN incorrecto y permite reintentar sin cerrar el perfil seleccionado

### Requirement: Bloqueo y cambio rápido de usuario
Mientras existe una sesión activa, la aplicación SHALL mostrar el nombre del miembro autenticado y ofrecer una acción accesible de cambio de usuario o bloqueo que cierre la sesión activa en memoria y vuelva inmediatamente a la pantalla de selección por PIN.

#### Scenario: Cambio rápido a otro conviviente
- **WHEN** un miembro autenticado pulsa la acción de cambiar de usuario
- **THEN** la aplicación limpia la sesión activa y muestra el selector de perfiles para autenticar a otro miembro con su PIN

### Requirement: Administración de miembros del hogar
Un miembro autenticado SHALL poder añadir nuevos convivientes (nombre y PIN inicial), editar nombres de miembros, cambiar su propio PIN verificando el actual, restablecer el PIN de otro conviviente olvidado y desactivar miembros que ya no participen.

#### Scenario: Alta de un nuevo miembro del hogar
- **WHEN** un miembro autenticado registra un nuevo conviviente con nombre no vacío y PIN válido de 4 a 6 dígitos
- **THEN** el nuevo miembro se persiste como activo en SQLite y aparece inmediatamente disponible para iniciar sesión con su PIN

#### Scenario: Cambio del propio PIN
- **WHEN** el miembro autenticado solicita cambiar su propio PIN proporcionando su PIN actual correcto y un nuevo PIN válido
- **THEN** el sistema actualiza su hash y sal en SQLite y a partir de ese momento solo acepta el nuevo PIN

#### Scenario: Restablecimiento de PIN olvidado en hogar de confianza
- **WHEN** un miembro autenticado restablece el PIN de otro conviviente proporcionando un nuevo PIN válido
- **THEN** el sistema actualiza el hash y sal del conviviente seleccionado sin perder su historial ni requerir su PIN anterior

#### Scenario: Desactivación lógica de un miembro
- **WHEN** un miembro autenticado desactiva a otro conviviente existiendo al menos otro miembro activo
- **THEN** el miembro pasa a estado inactivo (conservando su registro en SQLite para autoría histórica) y deja de mostrarse en la pantalla de acceso por PIN

#### Scenario: Protección del último miembro activo
- **WHEN** se intenta desactivar al único miembro activo restante del hogar
- **THEN** el sistema impide la operación e informa que debe existir al menos un miembro activo
