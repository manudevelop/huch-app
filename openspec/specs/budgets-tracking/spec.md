# budgets-tracking Specification

## Purpose

Permite crear, editar, eliminar lógicamente y consultar en tiempo real presupuestos de gasto asociados a una o varias cuentas y a una o varias categorías (heredando automáticamente las subcategorías de cualquier categoría padre sin doble cómputo), con periodos semanal, quincenal, mensual, anual o personalizado y visibilidad compartida o privada derivada automáticamente de las cuentas seleccionadas.

## Requirements

### Requirement: Creación, edición y baja lógica de presupuestos multicuentas y multicategorías
El sistema SHALL permitir a un miembro autenticado crear, editar y eliminar lógicamente (`is_deleted = 1`) presupuestos de gasto indicando nombre no vacío, límite en céntimos estrictamente positivo, periodo (`weekly`, `biweekly`, `monthly`, `yearly` o `custom`), al menos una cuenta visible no archivada y al menos una categoría de gasto (`kind = 'expense'`).

#### Scenario: Alta exitosa de presupuesto con múltiples cuentas y categorías de gasto
- **WHEN** un miembro crea el presupuesto `"Gastos del hogar"` mensual de `1200.00` asociado a `"Cuenta Casa"` y `"Tarjeta Compartida"`, y a las categorías `"Casa"` y `"Alimentación"`
- **THEN** el sistema persiste el presupuesto junto con sus relaciones en `budget_accounts` y `budget_categories` incrementando `revision` en futuras ediciones

#### Scenario: Rechazo de presupuesto con datos o relaciones inválidos
- **WHEN** un miembro intenta crear un presupuesto con límite `0`, sin cuentas seleccionadas, sin categorías seleccionadas, con una categoría de tipo `income` o con periodo `custom` sin fecha fin igual o posterior a la fecha de inicio
- **THEN** el sistema rechaza la operación con un error de validación y no persiste ningún registro parcial

### Requirement: Resolución de periodos semanal, quincenal, mensual, anual y personalizado
El sistema SHALL calcular de forma determinista el rango de fechas activo `[periodStart, periodEnd]` para una fecha de referencia dada según el tipo de periodo: lunes a domingo para `weekly`, ciclos de 14 días anclados en `start_date` para `biweekly`, mes calendario completo para `monthly`, año calendario completo para `yearly` y el rango fijo `[start_date, end_date]` para `custom`.

#### Scenario: Resolución exacta de ventanas de periodo para una fecha de referencia
- **WHEN** se evalúan presupuestos sobre la fecha de referencia `2027-02-17` (miércoles) con `start_date = '2027-02-01'`
- **THEN** `weekly` resuelve `2027-02-15` a `2027-02-21`, `biweekly` resuelve `2027-02-15` a `2027-02-28`, `monthly` resuelve `2027-02-01` a `2027-02-28` y `yearly` resuelve `2027-01-01` a `2027-12-31`

#### Scenario: Rango fijo en presupuesto personalizado
- **WHEN** existe un presupuesto `custom` con `start_date = '2027-07-01'` y `end_date = '2027-08-31'`
- **THEN** su periodo evaluado siempre abarca exactamente del `2027-07-01` al `2027-08-31`

### Requirement: Cálculo de gasto ejecutado con herencia padre a subcategorías sin doble cómputo
El sistema SHALL sumar únicamente los gastos activos (`type = 'expense'`, `is_deleted = 0`) dentro del rango `[periodStart, periodEnd]` en las cuentas del presupuesto y en sus categorías o subcategorías descendientes sin doble cómputo, y MUST calcular restante, porcentaje y estado (`ok`, `warning` desde 80 %, `exceeded` si supera el límite).

#### Scenario: Herencia de categoría padre a todas sus subcategorías sin doble cómputo
- **WHEN** un presupuesto de `"Casa"` con límite `1000.00` selecciona tanto la categoría padre `"Casa"` como su subcategoría `"Electricidad"`, y existen gastos activos en `"Alquiler / Hipoteca"` (`600.00`), `"Electricidad"` (`150.00`), `"Telecomunicaciones"` (`100.00`), un ingreso en `"Nómina"` (`2000.00`), una transferencia (`300.00`) y un gasto en `"Supermercado"` (`90.00`)
- **THEN** el gasto consumido es exactamente `85000` céntimos (`850.00`), el restante es `15000` céntimos (`150.00`), el porcentaje es `85` y el estado es `warning`

#### Scenario: Detección de presupuesto superado excluyendo gastos eliminados y fuera de periodo
- **WHEN** un presupuesto mensual de `200.00` tiene un gasto activo de `230.00` dentro del mes, un gasto eliminado lógicamente de `50.00` y un gasto del mes anterior de `80.00`
- **THEN** el gasto consumido es `23000` céntimos, el restante es `-3000` céntimos y el estado es `exceeded`

### Requirement: Visibilidad automática y privacidad estricta según cuentas asociadas
El sistema SHALL asignar automáticamente visibilidad `shared` a un presupuesto cuando todas sus cuentas asociadas sean compartidas y visibilidad `personal` (con `owner_user_id` igual al propietario) cuando incluya al menos una cuenta personal, ocultando completamente los presupuestos personales y bloqueando cualquier consulta, edición o eliminación sobre ellos por parte de otros convivientes.

#### Scenario: Presupuesto privado al incluir al menos una cuenta personal
- **WHEN** el usuario A crea un presupuesto combinando la cuenta compartida `"Cuenta Casa"` y su cuenta personal `"Mi Ahorro"`, y el usuario B consulta los presupuestos o intenta editar o eliminar ese presupuesto
- **THEN** el presupuesto queda guardado con `visibility = 'personal'` y propietario A, no aparece en el listado de B y cualquier intento de B por editarlo o eliminarlo falla con un error genérico de acceso

#### Scenario: Presupuesto compartido visible y editable para todo el hogar
- **WHEN** el usuario A crea un presupuesto asociado únicamente a cuentas compartidas
- **THEN** el presupuesto queda guardado con `visibility = 'shared'` y el usuario B puede consultar su progreso, editarlo y eliminarlo
