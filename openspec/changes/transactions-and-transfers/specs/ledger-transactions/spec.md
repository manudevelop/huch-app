# Spec Delta: ledger-transactions

## Purpose

Permite registrar, consultar, filtrar, editar y eliminar lógicamente gastos, ingresos y transferencias entre cuentas del hogar con autoría automática, doble fecha, clasificación por categoría o subcategoría, privacidad estricta en cuentas personales y cálculo actualizado de saldos por cuenta.

## ADDED Requirements

### Requirement: Registro de gastos e ingresos con autoría y doble fecha
El sistema SHALL permitir a un miembro autenticado registrar gastos (`expense`) e ingresos (`income`) sobre una cuenta visible no archivada, con importe estrictamente positivo en céntimos, fecha del movimiento (`YYYY-MM-DD`), descripción opcional, categoría o subcategoría opcional coherente con el tipo de movimiento, y registro automático inmutable del autor (`created_by_user_id`) y marca temporal de registro (`recorded_at`).

#### Scenario: Registro exitoso de gasto con subcategoría y fecha anterior
- **WHEN** el usuario A registra un gasto de `45.90` en la cuenta compartida `"Cuenta Casa"` con fecha `2026-12-20`, categoría `"Electricidad"` (tipo `expense`) y nota `"Factura diciembre"`
- **THEN** el sistema persiste el movimiento con `amount_cents = 4590`, `transaction_date = "2026-12-20"`, `created_by_user_id` igual al usuario A y `recorded_at` con la marca temporal actual

#### Scenario: Rechazo de importe no positivo o categoría incompatible
- **WHEN** un miembro intenta registrar un gasto con importe `0` o negativo, o con una categoría de tipo `income`
- **THEN** el sistema rechaza la operación con un error de validación y no crea ningún registro en SQLite

### Requirement: Transferencias entre cuentas sin distorsionar categorías
El sistema SHALL permitir registrar transferencias (`transfer`) entre dos cuentas distintas visibles y no archivadas del hogar con importe estrictamente positivo y sin categoría, restando el importe del saldo de la cuenta origen y sumándolo al saldo de la cuenta destino.

#### Scenario: Transferencia entre cuenta personal y cuenta compartida
- **WHEN** el usuario A registra una transferencia de `500.00` desde su cuenta personal `"Mi Ahorro"` hacia la cuenta compartida `"Cuenta Casa"`
- **THEN** el saldo de `"Mi Ahorro"` disminuye en `50000` céntimos, el saldo de `"Cuenta Casa"` aumenta en `50000` céntimos y la transferencia se guarda sin categoría

#### Scenario: Rechazo de transferencia a la misma cuenta
- **WHEN** un usuario intenta crear una transferencia con la misma cuenta como origen y destino
- **THEN** el sistema rechaza la operación indicando que origen y destino deben ser cuentas distintas

### Requirement: Privacidad de cuentas personales en movimientos y transferencias
El sistema SHALL ocultar completamente a otros convivientes los movimientos cuya cuenta (o ambas cuentas en una transferencia) sea personal ajena, y SHALL enmascarar el nombre e identificador de la cuenta personal ajena cuando una transferencia conecte una cuenta personal con una cuenta compartida.

#### Scenario: Enmascaramiento de origen personal en transferencia hacia cuenta compartida
- **WHEN** el usuario A transfiere `500.00` desde su cuenta personal `"Mi Ahorro"` a la cuenta compartida `"Cuenta Casa"`, y el usuario B consulta los movimientos
- **THEN** el usuario B ve la transferencia de `500.00` entrando en `"Cuenta Casa"` con el origen enmascarado como cuenta personal privada, sin exponer ni el nombre `"Mi Ahorro"` ni su identificador

#### Scenario: Ocultamiento total de gastos personales ajenos
- **WHEN** el usuario A registra un gasto en su cuenta personal `"Mi Ahorro"` y el usuario B consulta el listado de movimientos
- **THEN** ese movimiento no aparece en el listado ni afecta a ningún saldo visible para el usuario B

### Requirement: Edición, baja lógica y filtrado jerárquico de movimientos
El sistema SHALL permitir editar o eliminar lógicamente (`is_deleted = 1`) cualquier movimiento cuyas cuentas involucradas sean visibles para el miembro autenticado, y SHALL ofrecer filtrado por cuenta, tipo, rango de fechas y categoría/subcategoría donde filtrar por una categoría padre incluye automáticamente todas sus subcategorías.

#### Scenario: Filtrado por categoría padre incluyendo subcategorías
- **WHEN** existen gastos en las subcategorías `"Alquiler / Hipoteca"` y `"Electricidad"` (hijas de `"Casa"`) y otro en `"Supermercado"`, y un miembro filtra los movimientos por la categoría padre `"Casa"`
- **THEN** el sistema devuelve únicamente los gastos de `"Casa"` y de todas sus subcategorías, excluyendo `"Supermercado"`

#### Scenario: Edición y eliminación lógica con actualización inmediata de saldos
- **WHEN** un miembro edita el importe de un gasto en `"Cuenta Casa"` o lo elimina lógicamente
- **THEN** el movimiento actualiza su `revision` (o pasa a `is_deleted = 1` sin desaparecer físicamente de SQLite) y el saldo calculado de `"Cuenta Casa"` refleja el cambio inmediatamente

#### Scenario: Bloqueo de mutación sobre transferencia con cuenta personal ajena
- **WHEN** el usuario B intenta editar o eliminar una transferencia creada por el usuario A desde una cuenta personal de A hacia una cuenta compartida
- **THEN** el sistema rechaza la operación por falta de acceso a todas las cuentas de la transferencia

### Requirement: Cálculo de saldo actual por cuenta
El sistema SHALL calcular el saldo actual de cada cuenta visible como su saldo inicial más los ingresos activos, menos los gastos activos, más las transferencias activas recibidas y menos las transferencias activas enviadas.

#### Scenario: Cálculo combinado de saldo con ingresos, gastos y transferencias
- **WHEN** una cuenta tiene saldo inicial `1000.00`, recibe un ingreso de `500.00`, registra un gasto de `120.50`, recibe una transferencia de `200.00` y envía una transferencia de `50.00`
- **THEN** el sistema calcula un saldo actual exacto de `152950` céntimos (`1529.50`)
