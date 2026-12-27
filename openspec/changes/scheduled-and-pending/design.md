# Design

## Context

HuchApp ya cuenta con cuentas compartidas/personales (`accounts`), categorías jerárquicas de 2 niveles (`categories`), movimientos y transferencias con saldos en vivo (`transactions`), y adjuntos de tickets cifrados localmente (`receipts`). Véase `proposal.md` para la motivación y alcance de este slice.

Al implementar `scheduled-and-pending` antes de la sincronización en la nube (`encrypted-drive-sync`), las tablas y claves deterministas quedan cerradas en el modelo de dominio para que el futuro motor de deltas y conflictos las consuma directamente sin migraciones retroactivas.

## Goals / Non-Goals

**Goals:**
- Diseñar un motor puro y determinista de calendario ISO (`YYYY-MM-DD`) libre de fallos de husos horarios/DST para todos los periodos (`once`, `weekly`, `biweekly`, `monthly`, `yearly`, `custom`), rangos orientativos y ajuste a días hábiles (`none`, `next`, `previous`).
- Implementar RFC 4122 `UUIDv5` nativo sobre `crypto.subtle.digest('SHA-1', ...)` para garantizar que ocurrencia y movimiento confirmado compartan exactamente el mismo GUID determinista.
- Mantener la confirmación atómica en SQLite (`transactions` + `scheduled_occurrences`) y compatible con adjunto de ticket cifrado opcional.
- Garantizar aislamiento estricto de cuentas personales en listado, contador de pendientes y mutaciones.

**Non-Goals:**
- Sincronización remota de conflictos entre dos confirmaciones concurrentes en dispositivos distintos (el `UUIDv5` aquí establecido prepara el terreno para que Slice 5 detecte la colisión por clave primaria).
- Festivos bancarios por país/región (solo se excluyen sábados y domingos).
- Programación automática en segundo plano (nunca se crean movimientos sin acción explícita del usuario).

## Decisions

### 1. Esquema SQLite — Migración `005_scheduled_transactions`

**Decisión**: crear dos tablas versionadas listas para sincronización (`id`, `revision`, `is_deleted`, `created_at`, `updated_at`):

```sql
CREATE TABLE scheduled_rules (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES household(id),
  type TEXT NOT NULL CHECK (type IN ('expense', 'income')),
  account_id TEXT NOT NULL REFERENCES accounts(id),
  category_id TEXT REFERENCES categories(id),
  name TEXT NOT NULL,
  expected_amount_cents INTEGER NOT NULL CHECK (expected_amount_cents > 0),
  recurrence TEXT NOT NULL CHECK (
    recurrence IN ('once', 'weekly', 'biweekly', 'monthly', 'yearly', 'custom')
  ),
  custom_interval_value INTEGER CHECK (
    (recurrence != 'custom' AND custom_interval_value IS NULL) OR
    (recurrence = 'custom' AND custom_interval_value IS NOT NULL AND custom_interval_value >= 1)
  ),
  custom_interval_unit TEXT CHECK (
    (recurrence != 'custom' AND custom_interval_unit IS NULL) OR
    (recurrence = 'custom' AND custom_interval_unit IS NOT NULL AND custom_interval_unit IN ('days', 'weeks', 'months'))
  ),
  start_date TEXT NOT NULL,
  end_date TEXT,
  date_window_days INTEGER NOT NULL DEFAULT 0 CHECK (date_window_days >= 0),
  business_day_rule TEXT NOT NULL DEFAULT 'none'
    CHECK (business_day_rule IN ('none', 'next', 'previous')),
  description TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  is_deleted INTEGER NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1)),
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE INDEX idx_scheduled_rules_household_active
  ON scheduled_rules(household_id, is_deleted, is_active);

CREATE TABLE scheduled_occurrences (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES household(id),
  scheduled_rule_id TEXT NOT NULL REFERENCES scheduled_rules(id),
  occurrence_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('confirmed', 'skipped')),
  transaction_id TEXT REFERENCES transactions(id),
  acted_by_user_id TEXT NOT NULL REFERENCES users(id),
  acted_at TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (scheduled_rule_id, occurrence_key),
  CHECK (
    (status = 'confirmed' AND transaction_id IS NOT NULL) OR
    (status = 'skipped' AND transaction_id IS NULL)
  )
);

CREATE INDEX idx_scheduled_occurrences_rule
  ON scheduled_occurrences(scheduled_rule_id, occurrence_key);
```

- **Alternativa considerada**: pre-materializar filas futuras en `scheduled_occurrences` para los próximos años. Descartado porque infla SQLite y los deltas de sincronización, y obliga a regenerar/borrar filas al editar una regla. Con proyección virtual de pendientes + persistencia solo de ocurrencias resueltas (`confirmed` / `skipped`), SQLite se mantiene mínimo y limpio.

### 2. Generador RFC 4122 `UUIDv5` y clave canónica de ocurrencia

**Decisión**: implementar `uuidv5(namespaceUuid: string, name: string): Promise<string>` en `src/infrastructure/crypto/uuidv5.ts` usando `globalThis.crypto.subtle.digest('SHA-1', concat(namespaceBytes, utf8(name)))`, aplicando los bits de versión (`(hash[6] & 0x0f) | 0x50`) y variante RFC 4122 (`(hash[8] & 0x3f) | 0x80`).

- **Namespace fijo de HuchApp**: `HUCHAPP_SCHEDULE_NAMESPACE = '6b9f2c10-4e3a-5f8d-9b2c-1a7e8f0d3c4b'`.
- **Clave canónica**: `${scheduledRuleId}|${occurrenceKey}|${accountId}` donde `occurrenceKey` es la fecha nominal `YYYY-MM-DD` del ciclo (previa al ajuste de día hábil y a la fecha real de confirmación).
- **Por qué `scheduledRuleId` (UUID) en lugar del nombre libre**: si un usuario renombra `"Luz"` a `"Electricidad"` después de que otro dispositivo confirmara la ocurrencia, usar `scheduledRuleId` mantiene intacto el `UUIDv5` de la ocurrencia para que la colisión siga funcionando sin romperse por cambios de texto.
- **Identificador compartido**: al confirmar, tanto `scheduled_occurrences.id` como `transactions.id` (y `scheduled_occurrences.transaction_id`) toman exactamente ese `UUIDv5`. Para ello, `transactionService.createTransaction` acepta un campo opcional `explicitId?: string` (o el servicio ejecuta la inserción atómica dentro de `db.transaction` reutilizando las mismas validaciones).

### 3. Motor puro de fechas calendario y recurrencias (`scheduleCalculator.ts`)

**Decisión**: trabajar exclusivamente con tuplas `(year, month, day)` parseadas desde `YYYY-MM-DD` y `Date.UTC(y, m - 1, d)` (nunca fechas locales `new Date('YYYY-MM-DD')` con `getDate()`/`setDate()`), evitando por completo errores de cambio de hora (DST) o huso horario entre dispositivos.

- **Avance por periodo** (a partir del ancla `start_date` y paso `step = 0, 1, 2, ...`):
  - `once`: solo `step = 0` (`start_date`).
  - `weekly`: `addDays(start_date, step * 7)`.
  - `biweekly`: `addDays(start_date, step * 14)`.
  - `monthly`: `addMonthsClamped(start_date, step)` (calculado siempre desde el día original de `start_date`: `31 ene -> 28 feb -> 31 mar`, nunca acumulativo `28 feb -> 28 mar`).
  - `yearly`: `addMonthsClamped(start_date, step * 12)` (`29 feb 2028 -> 28 feb 2029 -> 29 feb 2032`).
  - `custom`: según `custom_interval_unit`: `days` (`step * value`), `weeks` (`step * value * 7`), `months` (`addMonthsClamped(start_date, step * value)`).
- **Regla de días hábiles (`adjustBusinessDay`)**:
  - Día de semana UTC (`getUTCDay()`): `6` = sábado, `0` = domingo.
  - `'next'`: sábado `+2` días, domingo `+1` día (lunes).
  - `'previous'`: sábado `-1` día, domingo `-2` días (viernes).
  - `'none'`: sin desplazamiento.
- **Rango orientativo**:
  - `expectedDate = adjustBusinessDay(nominalDate, businessDayRule)`.
  - `expectedEndDate = dateWindowDays > 0 ? addDays(expectedDate, dateWindowDays) : null`.
- **Horizonte y cota de seguridad**:
  - `listPendingOccurrences(householdId, viewerUserId, { referenceDate, horizonDays = 30 })` proyecta las ocurrencias cuya `expectedDate <= addDays(referenceDate, horizonDays)` y cuya `nominalDate <= end_date` (si existe), con cota de seguridad de `500` ocurrencias por regla para evitar bucles excesivos con fechas históricas muy antiguas.
  - Excluye las ocurrencias presentes en `scheduled_occurrences` (`confirmed` o `skipped`), marca como `isOverdue = (expectedEndDate ?? expectedDate) < referenceDate` y ordena cronológicamente por `expectedDate ASC`.

### 4. Confirmación atómica y adjunto de ticket opcional

**Decisión**:
- `confirmOccurrence(input)` valida acceso a la cuenta de la regla (`findVisibleAccountById`), comprueba que la cuenta no esté archivada, calcula el `occurrenceId = await computeOccurrenceGuid(rule.id, occurrenceKey, rule.accountId)`, verifica que no exista ya en `scheduled_occurrences`, y ejecuta en **una única transacción SQLite (`db.transaction`)**:
  1. `insertTransactionRecord(tx, { id: occurrenceId, ... })` (usando `amountCents` real, `transactionDate` real, `description` real, `createdByUserId = actorUserId`, `recordedAt = now`).
  2. `insertScheduledOccurrenceRecord(tx, { id: occurrenceId, status: 'confirmed', transactionId: occurrenceId, ... })`.
- Si el usuario seleccionó un ticket opcional (`receiptFile`), tras confirmar la transacción SQLite se invoca `receiptService.attachReceipt({ transactionId: occurrenceId, actorUserId, file })` (el mismo patrón de Slice 4: si falla por clave maestra bloqueada, el movimiento confirmado se conserva y se notifica el desbloqueo para adjuntarlo).

### 5. Integración en UI (`ScheduledPanel.tsx` + pestaña `Pendientes` en `App.tsx`)

- La barra de navegación de `App.tsx` incorpora la pestaña **Pendientes** justo después de **Movimientos**, mostrando un badge numérico cuando `pendingOccurrences.length > 0` (calculado solo sobre cuentas visibles para el usuario activo).
- `ScheduledPanel.tsx` se estructura en dos bloques claros:
  1. **Pendientes por confirmar**: selector rápido de horizonte (`Hoy`, `7 días`, `30 días`, `90 días`), tarjetas ordenadas cronológicamente con etiqueta de vencimiento (`Vencido` / fecha o rango `DD/MM – DD/MM`), botones **Confirmar** (despliega formulario inline con importe real, fecha real, descripción y ticket opcional cámara/archivo) y **Omitir**.
  2. **Planificaciones**: formulario para crear/editar reglas (tipo, cuenta, categoría filtrada por tipo, nombre, importe orientativo, periodicidad + intervalo personalizado condicional, fecha inicio, fecha fin opcional, ventana de días opcional y regla de días hábiles) y listado de reglas visibles con acciones de editar, pausar/reactivar y eliminar lógicamente.

## Risks / Trade-offs

- **[Regla con `start_date` muy antigua en el pasado generando decenas de vencidos]** → Cota de seguridad de 500 ocurrencias por regla en el calculador y acción rápida de **Omitir** en cada pendiente (o editar `start_date` de la regla si solo se quiere planificar a futuro).
- **[Cambio de `account_id` al editar una regla con ocurrencias futuras]** → El `UUIDv5` incluye `account_id`; las ocurrencias ya resueltas permanecen registradas por `(scheduled_rule_id, occurrence_key)` (restricción `UNIQUE`), por lo que nunca reaparecen como pendientes aunque se edite la regla.
- **[Confirmación de una regla cuya cuenta se archivó posteriormente]** → La consulta de pendientes filtra cuentas activas (`a.is_archived = 0`) y `confirmOccurrence` rechaza cuentas archivadas, impidiendo movimientos en cuentas cerradas.

## Migration Plan

- La migración `005_scheduled_transactions` es estrictamente aditiva (`CREATE TABLE scheduled_rules`, `CREATE TABLE scheduled_occurrences` y sus índices) y se aplica automáticamente en `runMigrations` sin tocar tablas ni registros existentes.
