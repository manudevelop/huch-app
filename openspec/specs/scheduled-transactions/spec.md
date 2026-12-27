# scheduled-transactions Specification

## Purpose

Permite planificar gastos e ingresos futuros puntuales o recurrentes con fecha o rango orientativo y ajuste opcional a días hábiles, mostrarlos siempre en una zona dedicada de Pendientes para confirmarlos manualmente (con importe, fecha y ticket reales) u omitirlos, asignarles un GUID determinista `UUIDv5` que evite duplicados al sincronizar y mantener aisladas las planificaciones de cuentas personales.

## Requirements

### Requirement: Creación y gestión de reglas de gastos e ingresos planificados
El sistema SHALL permitir a un miembro autenticado crear, editar, pausar/reactivar y eliminar lógicamente (`is_deleted = 1`) reglas de gastos (`expense`) o ingresos (`income`) sobre una cuenta visible no archivada, con nombre, importe orientativo positivo en céntimos, categoría opcional coherente con el tipo, fecha de inicio (`YYYY-MM-DD`), fecha de fin opcional y periodicidad `once`, `weekly`, `biweekly`, `monthly`, `yearly` o `custom` (cada `N` días, semanas o meses).

#### Scenario: Alta de gasto mensual y de gasto personalizado válido
- **WHEN** un miembro registra un gasto planificado `"Alquiler"` mensual de `850.00` desde `2027-01-01` en `"Cuenta Casa"` y un gasto `"Revisión caldera"` personalizado cada `6` meses de `120.00`
- **THEN** el sistema persiste ambas reglas activas en SQLite sin crear ningún movimiento automático en `transactions`

#### Scenario: Rechazo de regla con datos o periodicidad inválidos
- **WHEN** un miembro intenta crear una regla con importe orientativo `0`, con fecha fin anterior a la fecha de inicio, con categoría de tipo incompatible o con periodo `custom` sin intervalo positivo y unidad válida
- **THEN** el sistema rechaza la operación con un error de validación y no persiste ningún registro

### Requirement: Rango orientativo de fechas y ajuste opcional a días hábiles
El sistema SHALL soportar una ventana orientativa opcional (`date_window_days >= 0`) para expresar rangos de fechas por ocurrencia y una regla de días hábiles (`none`, `next`, `previous`) que excluya sábados y domingos desplazando la fecha orientativa al lunes siguiente o al viernes anterior, preservando además el ajuste correcto de fin de mes en recurrencias mensuales y anuales.

#### Scenario: Desplazamiento a día hábil y rango orientativo en ocurrencia de fin de semana
- **WHEN** una regla mensual comienza el `2027-01-01` con `date_window_days = 4` y `business_day_rule = 'next'` y una ocurrencia nominal cae en sábado `2027-05-01`
- **THEN** la ocurrencia pendiente generada mantiene `occurrence_key = '2027-05-01'`, desplaza su fecha orientativa esperada al lunes hábil `2027-05-03` y calcula la fecha fin orientativa del rango en `2027-05-07`

#### Scenario: Ajuste seguro de día 31 en recurrencia mensual
- **WHEN** una regla mensual comienza el `2027-01-31` con `business_day_rule = 'none'`
- **THEN** la ocurrencia de febrero se calcula en `2027-02-28` y la de marzo vuelve a `2027-03-31`

### Requirement: Identificador determinista UUIDv5 por ocurrencia planificada
El sistema SHALL generar un identificador único determinista (`UUIDv5`) para cada ocurrencia a partir de la regla, su fecha nominal (`occurrence_key`) y su cuenta asociada, y MUST reutilizar ese mismo identificador tanto en el registro de resolución de la ocurrencia como en el movimiento creado al confirmarla para impedir duplicados.

#### Scenario: Determinismo del identificador entre llamadas y dispositivos
- **WHEN** se calcula el identificador de la ocurrencia `2027-02-01` de la misma regla y cuenta dos veces de forma independiente
- **THEN** ambas ejecuciones producen exactamente el mismo `UUIDv5` válido según RFC 4122, y al cambiar la regla, la fecha nominal o la cuenta el identificador resultante es distinto

#### Scenario: Prevención de doble confirmación de la misma ocurrencia
- **WHEN** una ocurrencia ya fue confirmada (creando el movimiento con ese `UUIDv5`) u omitida y se intenta confirmar de nuevo la misma ocurrencia
- **THEN** el sistema rechaza la segunda confirmación sin duplicar el movimiento en `transactions`

### Requirement: Zona de Pendientes con confirmación manual y omisión sin autocontabilización
El sistema SHALL mostrar todas las ocurrencias pendientes (vencidas sin resolver y próximas dentro del horizonte configurado) en una zona dedicada de Pendientes con contador visible, nunca contabilizarlas automáticamente, y permitir confirmarlas ajustando importe real, fecha real, descripción y ticket opcional, u omitirlas sin crear movimiento.

#### Scenario: Confirmación manual con ajuste de importe real, fecha real y ticket opcional
- **WHEN** un miembro confirma un pendiente de `"Electricidad"` estimado en `70.00` para el `2027-01-05` ajustando el importe real a `64.30`, fecha real `2027-01-07` y adjuntando un ticket
- **THEN** el sistema crea atómicamente el gasto en `transactions` con `id` igual al `UUIDv5` de la ocurrencia, importe `6430`, fecha `2027-01-07` y autoría del miembro que confirmó, adjunta el ticket cifrado, marca la ocurrencia como `confirmed`, actualiza el saldo de la cuenta y retira la ocurrencia de la lista de Pendientes

#### Scenario: Omisión de una ocurrencia pendiente sin alterar saldos
- **WHEN** un miembro pulsa omitir sobre una ocurrencia pendiente
- **THEN** el sistema registra la ocurrencia con estado `skipped` y `transaction_id = NULL`, desaparece de la lista de Pendientes y no crea ningún movimiento ni altera el saldo de la cuenta

### Requirement: Privacidad estricta de planificaciones y pendientes en cuentas personales
El sistema SHALL heredar la visibilidad de cada regla planificada y sus ocurrencias pendientes desde su cuenta asociada, ocultando completamente a otros convivientes las reglas, los pendientes, el contador y cualquier acción sobre planificaciones de cuentas personales ajenas.

#### Scenario: Aislamiento total de reglas y pendientes de una cuenta personal ajena
- **WHEN** el usuario A crea un gasto planificado en su cuenta personal `"Mi Ahorro"` con una ocurrencia pendiente hoy y el usuario B consulta Pendientes, el contador de pendientes o las reglas planificadas
- **THEN** el usuario B no ve ni la regla ni la ocurrencia ni su suma en el contador, y cualquier intento directo de B por confirmar, omitir, editar o eliminar esa planificación falla con un error genérico de acceso
