# Design

## Context

HuchApp almacena todo su estado de dominio en SQLite local con 6 migraciones ya estabilizadas (`household`, `users`, `accounts`, `categories`, `transactions`, `receipts`, `scheduled_rules`, `scheduled_occurrences`, `budgets`, `budget_accounts`, `budget_categories`). Todas las tablas raíz ya tienen `id` UUID, `revision` incremental monotónica en cada mutación, timestamps `created_at`/`updated_at` y borrado lógico/archivado (`is_deleted`/`is_archived`). Además ya existen `binaryCrypto.ts` (`AES-256-GCM` v1 con AAD y `sha256Hex`), `keyVault.ts` (`CryptoKey` no exportable), `receiptBlobStore.ts` (`IndexedDB` + memoria) y `uuidv5.ts` (`computeOccurrenceGuid`). Véase `proposal.md` para la motivación y límites de alcance entre 7a y 7b.

## Goals / Non-Goals

**Goals:**
- Desacoplar por completo el motor de sincronización del almacenamiento remoto mediante `StorageProvider` (`list`, `get`, `put`, `delete`), permitiendo probar escenarios multi-dispositivo complejos en Vitest con `MemoryStorageProvider`, SQLite real y Web Crypto real.
- Capturar cambios locales de forma determinista y sin duplicar código en los 9 repositorios existentes usando una tabla de marcas de agua sincronizadas (`sync_entity_watermarks`) comparada contra `revision`.
- Garantizar integridad referencial (`PRAGMA foreign_keys = ON`) al aplicar snapshots y deltas remotos mediante orden topológico de entidades y de categorías padre->hija.
- Tratar `budgets` + `budget_accounts` + `budget_categories` como un agregado atómico sincronizado bajo el ID del presupuesto.
- Garantizar privacidad de conflictos de cuentas personales en SQLite y en la UI.

**Non-Goals:**
- No se implementa aquí HTTP/OAuth de Google Drive ni Cloudflare Pages Functions (Slice 7b).
- No se implementa fusión campo a campo tipo CRDT: el usuario espera detección clara y resolución explícita `local` vs `remote` (especialmente en colisiones de pendientes `UUIDv5`).

## Decisions

### 1. Abstracción `StorageProvider` y estructura de archivos remotos
- **Decisión**: Definir `StorageProvider` en `src/infrastructure/storage/storageProvider.ts`:
  - `list(prefix: string): Promise<string[]>` (rutas relativas ordenadas lexicográficamente)
  - `get(path: string): Promise<Uint8Array | null>`
  - `put(path: string, data: Uint8Array, contentType?: string): Promise<void>`
  - `delete(path: string): Promise<void>`
- **Estructura de rutas dentro de la carpeta del hogar**:
  - `manifest.json`: JSON en texto plano sin datos personales (`version`, `householdId`, `kdfSalt`, `kdfIterations`, `keyCheckCiphertext`, `keyCheckIv`, `latestSnapshot`, `updatedAt`).
  - `changes/<timestampMs>_<deviceId>_<seqPadded>.enc`: sobre `AES-256-GCM` v1 con AAD `delta:<path>`.
  - `snapshots/<timestampMs>_<deviceId>.enc`: sobre `AES-256-GCM` v1 con AAD `snapshot:<path>`.
  - `receipts/<receiptId>.enc`: sobre `AES-256-GCM` v1 con AAD `receipt:<receiptId>` (mismo formato exacto que ya guarda `ReceiptBlobStore`!).
- **Por qué**: Reutiliza exactamente el mismo sobre binario que `ReceiptService` ya cifra en local (subir un ticket es literalmente leer de `ReceiptBlobStore` y hacer `storageProvider.put('receipts/' + id + '.enc', bytes)` sin re-cifrar!). Además, los archivos bajo `changes/` son *append-only*, evitando condiciones de carrera de escritura en Google Drive.

### 2. Detección de cambios locales por `sync_entity_watermarks` (en lugar de triggers SQLite o modificar los 9 repositorios)
- **Decisión**: Añadir la migración `007_sync_metadata` con 4 tablas:
  - `sync_state (id INTEGER PRIMARY KEY CHECK (id = 1), device_id TEXT NOT NULL, local_seq INTEGER NOT NULL DEFAULT 0, last_synced_at TEXT, last_snapshot_path TEXT, deltas_since_snapshot INTEGER NOT NULL DEFAULT 0)`
  - `sync_entity_watermarks (entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, synced_revision INTEGER NOT NULL, synced_payload_json TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (entity_type, entity_id))`
  - `sync_applied_deltas (delta_path TEXT PRIMARY KEY, applied_at TEXT NOT NULL)`
  - `sync_conflicts (id TEXT PRIMARY KEY, household_id TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, reason TEXT NOT NULL CHECK (reason IN ('concurrent_edit', 'deterministic_occurrence_collision')), local_payload_json TEXT NOT NULL, remote_payload_json TEXT NOT NULL, remote_revision INTEGER NOT NULL, visibility TEXT NOT NULL CHECK (visibility IN ('shared', 'personal')), owner_user_id TEXT REFERENCES users(id), status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')), resolved_choice TEXT CHECK (resolved_choice IN ('local', 'remote')), created_at TEXT NOT NULL, resolved_at TEXT)`
- **Por qué**: Todos los repositorios ya incrementan `revision = revision + 1` en cada escritura. Comparar la fila actual con `sync_entity_watermarks` detecta automáticamente altas (`watermark` ausente -> `baseRevision = 0`) y ediciones/bajas (`row.revision > synced_revision` -> `baseRevision = synced_revision`), compactando múltiples ediciones offline sobre la misma fila en una única operación delta sin tocar los 9 repositorios ni mantener 18 triggers SQLite.
- **Alternativas consideradas**:
  - *Outbox explícito en cada repositorio*: alto riesgo de olvidar alguna mutación (como cascadas en `transactionService` o `budget_accounts`), mucho código repetido.
  - *Triggers SQLite*: complican el borrado/actualización de tablas de unión (`budget_accounts`, `budget_categories`) y no evitan tener que reconstruir el agregado completo.

### 3. Reglas de fusión, colisión `UUIDv5` y resolución de conflictos
- **Orden topológico obligatorio** en deltas y snapshots:
  `household` -> `users` -> `accounts` -> `categories` (padres `parent_id IS NULL` antes que hijas) -> `transactions` -> `receipts` -> `scheduled_rules` -> `scheduled_occurrences` -> `budgets` (con `accountIds` y `categoryIds`).
- **Comparación canónica al aplicar operación remota `(entityType, entityId, baseRevision, revision, payload)`**:
  1. Si la entidad **no existe localmente**: insertar la fila remota y guardar `watermark(revision, payload)`. Si es un `receipt` activo cuyo blob no existe en `ReceiptBlobStore`, insertar con `local_status = 'pending_download'`.
  2. Si la entidad **existe localmente** y **no hay edición local pendiente** (`watermark` existe y `local.revision === watermark.synced_revision`):
     - Si `remote.revision > local.revision` (o `baseRevision >= local.revision`): aplicar fila remota y actualizar `watermark`.
     - Si `remote.revision <= local.revision`: no-op idempotente.
  3. Si la entidad **existe localmente** y **hay edición local pendiente** (`watermark` ausente — típico de creación concurrente con mismo PK `UUIDv5` — o `local.revision > watermark.synced_revision`):
     - Comparar campos canónicos de negocio (excluyendo `revision`, `updated_at`, `created_at` y `local_status`):
       - **Si son idénticos**: fusión silenciosa -> actualizar `local.revision = Math.max(local.revision, remote.revision)` y actualizar `watermark`.
       - **Si divergen**: NO sobrescribir ni duplicar; registrar/actualizar conflicto `open` en `sync_conflicts` con `reason = 'deterministic_occurrence_collision'` si `entityType === 'scheduled_occurrence'` o si `entityType === 'transaction'` con `baseRevision === 0`, y `'concurrent_edit'` en el resto.
- **Tratamiento cohesivo de ocurrencias `UUIDv5` (`confirmed` vs `skipped` o doble confirmación)**:
  - Cuando ambos dispositivos confirman offline la misma ocurrencia `UUIDv5` con distinto importe/fecha: `transactions(occId)` entra en conflicto; si además `scheduled_occurrences(occId)` diverge en `acted_by_user_id`, la aplicación guarda también el conflicto (o actualiza el registro vinculado al resolver).
  - Cuando el dispositivo A confirma (`transactions(occId)` + `scheduled_occurrences(occId, status='confirmed', transaction_id=occId)`) y el dispositivo B omite (`scheduled_occurrences(occId, status='skipped', transaction_id=NULL)`):
    - Al recibir B el delta de A: `transactions(occId)` se inserta limpiamente, y al llegar `scheduled_occurrences(occId)` se detecta conflicto (`skipped` vs `confirmed`) y se **oculta/soft-deletea** temporalmente `transactions(occId)` NO — mejor aún: cuando A recibe el delta de B, `scheduled_occurrences(occId)` detecta conflicto (`confirmed` vs `skipped`) manteniendo la confirmación local de A; cuando B recibe el delta de A, el motor detecta antes de insertar `transactions(occId)` si ya existe una ocurrencia local `skipped` con `id === occId` — o inserta `transactions(occId)` con `is_deleted = 1`? Aún más simple y limpio: en `sync_conflicts`, si `entityType === 'scheduled_occurrence'` y la versión remota es `confirmed`, el payload del conflicto incluye `linkedTransaction` (tomado del mismo delta remoto si vino junto); si B ya tenía `skipped`, NO se inserta la transacción hasta que B elija `'remote'` (evitando alterar el saldo de B antes de resolver el conflicto!). Y si A (que tenía `confirmed`) elige `'remote'` (`skipped`), la resolución marca `scheduled_occurrences.status = 'skipped', transaction_id = NULL` y realiza soft-delete (`is_deleted = 1, revision = revision + 1`) de `transactions(occId)`!
- **Propagación tras resolver un conflicto**:
  - Elegir **`local`**: incrementa `revision = Math.max(local.revision, conflict.remoteRevision) + 1`, actualiza `watermark.synced_revision = conflict.remoteRevision`, y marca el conflicto `resolved ('local')`. En el siguiente `syncNow()`, se publica un delta con `baseRevision = remoteRevision -> newRevision` que el otro dispositivo aplica limpiamente porque su estado local coincide con `remoteRevision`.
  - Elegir **`remote`**: aplica `remotePayload` con `revision = conflict.remoteRevision`, actualiza `watermark` a `(remoteRevision, remotePayload)` y marca el conflicto `resolved ('remote')`.

### 4. Privacidad en conflictos
- Al registrar un conflicto en `sync_conflicts`, se calcula `(visibility, owner_user_id)`:
  - `account`: directamente desde la cuenta (`visibility`, `owner_user_id`).
  - `budget`: directamente desde el presupuesto (`visibility`, `owner_user_id`).
  - `transaction` / `receipt` / `scheduled_rule` / `scheduled_occurrence`: si alguna cuenta asociada (`account_id` o `counterpart_account_id`) es `personal`, el conflicto hereda `visibility = 'personal'` y `owner_user_id = cuenta.owner_user_id`; en caso contrario `visibility = 'shared', owner_user_id = NULL`.
  - `household` / `user` / `category`: siempre `visibility = 'shared', owner_user_id = NULL`.
- `listVisibleConflicts(householdId, viewerUserId)` y `resolveConflict(conflictId, choice, viewerUserId)` filtran estrictamente por `visibility = 'shared' OR owner_user_id = viewerUserId`.

### 5. Descarga diferida de tickets en `ReceiptService`
- `createReceiptService` acepta un parámetro opcional `downloadReceiptBlob?: (receiptId: string) => Promise<Uint8Array | null>`.
- En `getReceiptImage`: si el blob no está en `ReceiptBlobStore` y `downloadReceiptBlob` está configurado, descarga `receipts/<id>.enc`, valida que descifra con `masterKey` y AAD `receipt:<id>` y que el `sha256` del texto plano coincide con `record.sha256`, lo guarda en `ReceiptBlobStore`, actualiza `receipts.local_status = 'synced'` (sin incrementar `revision`), y devuelve la imagen descifrada.

### 6. UI de conflictos
- Nuevo componente `src/features/sync/SyncConflictsModal.tsx` reutilizando `src/shared/ui/Modal.tsx`, más un aviso compacto en `App.tsx` (solo visible cuando `conflicts.length > 0` para el usuario autenticado) que muestra el contador de conflictos y abre la modal lado a lado (**Versión local** vs **Versión remota**) con botones **Elegir versión local** y **Elegir versión remota**.

## Risks / Trade-offs

- **[FK al hidratar categorías con dos niveles o transferencias]** → El codec ordena siempre las categorías con `parent_id IS NULL` primero y el resto después, y las entidades en orden estricto `household -> users -> accounts -> categories -> transactions -> receipts -> scheduled_rules -> scheduled_occurrences -> budgets`.
- **[Conflicto `confirmed` vs `skipped` en `UUIDv5` sin alterar saldo prematuramente]** → Al procesar un delta entrante que contiene una transacción con `id` igual al de una ocurrencia `scheduled_occurrences` ya resuelta como `skipped` localmente, la transacción entrante se guarda dentro del conflicto (`linkedTransaction`) sin insertarla todavía en `transactions`; solo se inserta si el usuario elige la versión remota.
- **[Clave maestra bloqueada al intentar sincronizar]** → `syncNow()` requiere `getMasterKey()`; si devuelve `null`, lanza `MasterKeyLockedError` sin tocar ni el remoto ni las marcas de agua.
- **[Borrado de recibo remoto vs caché local]** → Si llega un delta con `receipt.is_deleted = 1`, se actualiza el registro en SQLite y se elimina su blob local de `ReceiptBlobStore` si existía.

## Migration Plan

- La migración `007_sync_metadata` es puramente aditiva (solo tablas `sync_*` nuevas) y compatible hacia atrás con cualquier base de datos local existente (migraciones 1–6). Si un dispositivo ya tiene datos previos al actualizar a 7a, su primer `syncNow()` detectará las filas existentes sin watermark y publicará un delta/snapshot inicial íntegro.
