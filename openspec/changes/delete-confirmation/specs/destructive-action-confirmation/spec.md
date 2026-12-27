# Spec Delta

## Purpose

Define la protección unificada mediante diálogo de confirmación accesible antes de ejecutar cualquier acción de eliminación o baja que no pueda recuperarse desde la interfaz de HuchApp, evitando pérdidas accidentales en Android y Windows sin añadir fricción a las acciones reversibles.

## ADDED Requirements

### Requirement: Confirmación obligatoria en toda baja o eliminación irreversible en UI
La aplicación SHALL exigir confirmación explícita del usuario mediante un diálogo modal accesible (`role="alertdialog"`, `aria-modal="true"`) antes de ejecutar cualquier acción de eliminación o baja que no pueda recuperarse desde la interfaz, y SHALL mantener inmediatas las bajas recuperables (`Archivar cuenta`, `Archivar categoría` y `Pausar planificación`).

#### Scenario: Cancelación sin mutación en una acción irreversible
- **WHEN** el usuario activa una acción de eliminación o baja irreversible y pulsa `Cancelar`, la tecla `Escape` o el fondo externo del diálogo
- **THEN** el diálogo se cierra y no se ejecuta ninguna modificación ni eliminación sobre el registro

#### Scenario: Confirmación explícita ejecuta la baja y cierra el diálogo
- **WHEN** el usuario pulsa el botón de confirmación destructiva dentro del diálogo
- **THEN** la aplicación ejecuta la operación de baja correspondiente, cierra el diálogo al completarse con éxito y refleja el resultado en la vista

#### Scenario: Las acciones recuperables siguen ejecutándose de forma inmediata
- **WHEN** el usuario pulsa `Archivar` en una cuenta o categoría, o `Pausar` en una planificación
- **THEN** la acción se aplica directamente sin mostrar un diálogo de confirmación previo

### Requirement: Accesibilidad, opción segura por defecto y gestión de errores del diálogo
El diálogo de confirmación SHALL situar el foco inicial en el botón `Cancelar`, vincular su título y descripción mediante `aria-labelledby` y `aria-describedby`, impedir el cierre accidental mientras la operación está en curso y mostrar los errores dentro del propio diálogo sin cerrarlo.

#### Scenario: Foco inicial seguro y atributos accesibles
- **WHEN** se abre un diálogo de confirmación para una acción irreversible
- **THEN** el diálogo expone `role="alertdialog"` y `aria-modal="true"` con título y mensaje vinculados y el foco inicial recae sobre el botón `Cancelar`

#### Scenario: Bloqueo de cierre durante la operación en curso
- **WHEN** el usuario confirma la baja y la operación asíncrona sigue ejecutándose
- **THEN** los botones de acción quedan deshabilitados y pulsar `Escape` o hacer clic en el fondo externo no cierra el diálogo hasta que la operación termine

#### Scenario: Error durante la eliminación mantenido dentro del diálogo
- **WHEN** la operación confirmada falla con un error
- **THEN** el diálogo permanece abierto mostrando el mensaje de error accesible (`role="alert"`) para permitir reintentar o cancelar

### Requirement: Confirmación contextual al eliminar movimientos y tickets
Al eliminar un movimiento o un ticket adjunto, la aplicación SHALL mostrar en el diálogo de confirmación los datos identificativos del registro y advertir de cualquier eliminación en cascada o conservación del registro relacionado.

#### Scenario: Eliminar movimiento sin ticket adjunto
- **WHEN** el usuario pulsa `Eliminar` en un movimiento sin ticket adjunto
- **THEN** se muestra un diálogo de confirmación indicando el concepto, importe y cuenta del movimiento antes de eliminarlo

#### Scenario: Eliminar movimiento con ticket adjunto
- **WHEN** el usuario pulsa `Eliminar` en un movimiento que tiene un ticket adjunto activo
- **THEN** el diálogo de confirmación incluye un aviso explícito de que el ticket adjunto también se eliminará junto con el movimiento

#### Scenario: Eliminar ticket desde el visor manteniendo el visor abierto si se cancela
- **WHEN** el usuario pulsa `Eliminar ticket` dentro del visor de tickets
- **THEN** se abre un diálogo de confirmación por encima del visor aclarando que el movimiento se conserva; si cancela, solo se cierra la confirmación y el visor permanece abierto, y si confirma, se elimina el ticket y se cierran ambos diálogos

### Requirement: Confirmación contextual en planificaciones, pendientes y presupuestos
Al eliminar una planificación, omitir una ocurrencia pendiente o eliminar un presupuesto, la aplicación SHALL solicitar confirmación con el nombre y contexto del registro, aclarando el impacto sobre los movimientos del historial.

#### Scenario: Eliminar regla planificada conservando movimientos ya confirmados
- **WHEN** el usuario pulsa `Eliminar` en una regla planificada
- **THEN** el diálogo muestra el nombre de la planificación y aclara que los movimientos ya confirmados se conservan en el historial antes de eliminar la regla

#### Scenario: Omitir ocurrencia pendiente
- **WHEN** el usuario pulsa `Omitir` sobre una ocurrencia pendiente
- **THEN** el diálogo muestra el nombre y la fecha orientativa de la ocurrencia advirtiendo de que no se registrará ni volverá a aparecer como pendiente

#### Scenario: Eliminar presupuesto sin alterar movimientos
- **WHEN** el usuario pulsa `Eliminar` en un presupuesto
- **THEN** el diálogo muestra el nombre del presupuesto y aclara que los movimientos registrados no se eliminan antes de borrarlo

### Requirement: Confirmación contextual al desactivar convivientes del hogar
Al desactivar un conviviente activo del hogar, la aplicación SHALL exigir confirmación mostrando su nombre y advirtiendo de forma diferenciada cuando el miembro a desactivar sea el propio usuario con sesión iniciada.

#### Scenario: Desactivar a otro conviviente del hogar
- **WHEN** el usuario pulsa `Desactivar` sobre otro conviviente activo
- **THEN** el diálogo muestra el nombre del miembro y advierte de que dejará de poder iniciar sesión en el hogar antes de desactivarlo

#### Scenario: Desactivarse a sí mismo con aviso de cierre de sesión inmediato
- **WHEN** el usuario autenticado pulsa `Desactivar` sobre su propio perfil
- **THEN** el diálogo advierte explícitamente de que al confirmar se cerrará su sesión inmediatamente y dejará de poder acceder con su PIN
