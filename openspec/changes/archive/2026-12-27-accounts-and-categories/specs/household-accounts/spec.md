# Spec Delta: household-accounts

## Purpose

Permite a los convivientes crear, consultar, editar y archivar cuentas financieras compartidas del hogar y cuentas personales privadas, garantizando que las cuentas personales de un usuario sean completamente invisibles e inaccesibles para cualquier otro miembro.

## ADDED Requirements

### Requirement: Creación de cuentas compartidas y personales
El sistema SHALL permitir a un miembro autenticado crear cuentas de visibilidad `shared` (compartida para todo el hogar) o `personal` (asociada exclusivamente al usuario autenticado como propietario), especificando nombre, tipo de cuenta (`checking`, `savings`, `cash` o `card`) y saldo inicial exacto en céntimos.

#### Scenario: Alta de una cuenta compartida del hogar
- **WHEN** un miembro autenticado crea una cuenta con nombre `"Cuenta Casa"`, tipo `checking`, visibilidad `shared` y saldo inicial `1500.50`
- **THEN** el sistema persiste la cuenta en SQLite con `owner_user_id` nulo y `initial_balance_cents = 150050`, visible para todos los miembros del hogar

#### Scenario: Alta de una cuenta personal privada
- **WHEN** el usuario A crea una cuenta con nombre `"Mi Ahorro"`, tipo `savings`, visibilidad `personal` y saldo inicial `300.00`
- **THEN** el sistema persiste la cuenta con `owner_user_id` igual al identificador del usuario A y `initial_balance_cents = 30000`

#### Scenario: Rechazo de cuenta con nombre vacío
- **WHEN** un miembro intenta crear o renombrar una cuenta con nombre vacío o solo espacios
- **THEN** el sistema rechaza la operación con un error de validación y no modifica la base de datos

### Requirement: Aislamiento estricto de visibilidad para cuentas personales
El sistema SHALL garantizar que las consultas, listados y operaciones sobre cuentas para un usuario autenticado incluyan únicamente las cuentas compartidas del hogar y sus propias cuentas personales, ocultando completamente las cuentas personales de otros convivientes.

#### Scenario: Listado de cuentas desde la sesión de otro conviviente
- **WHEN** el usuario A tiene una cuenta personal `"Privada A"` y existe una cuenta compartida `"Gastos Casa"`, y el usuario B consulta sus cuentas
- **THEN** el usuario B ve únicamente `"Gastos Casa"` y sus propias cuentas personales, sin rastro alguno de `"Privada A"` ni en listas ni en totales

#### Scenario: Bloqueo de edición o archivado sobre cuenta personal ajena
- **WHEN** el usuario B intenta consultar, editar o archivar la cuenta personal perteneciente al usuario A usando su identificador
- **THEN** el sistema rechaza la operación como no disponible sin revelar la existencia ni los datos de dicha cuenta

### Requirement: Edición y archivado lógico de cuentas
Un miembro autenticado SHALL poder actualizar el nombre, tipo y saldo inicial de cualquier cuenta visible para él, así como archivarla o restaurarla mediante baja lógica para preservar el historial futuro de movimientos.

#### Scenario: Edición de datos de cuenta incrementando revisión
- **WHEN** un miembro edita el nombre o saldo inicial de una cuenta compartida o de su propia cuenta personal
- **THEN** el sistema persiste los cambios, incrementa el campo `revision` y actualiza `updated_at`

#### Scenario: Archivado lógico y restauración de cuenta
- **WHEN** un miembro archiva una cuenta visible
- **THEN** la cuenta pasa a estado archivado (ocultándose del listado activo por defecto pero conservando su registro en SQLite) y puede restaurarse posteriormente
