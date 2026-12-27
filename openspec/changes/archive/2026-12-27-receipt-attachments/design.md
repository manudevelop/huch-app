# Design

## Context

HuchApp ya dispone de SQLite WASM persistente en OPFS (`src/infrastructure/db/`), configuración del hogar con testigo cifrado `PBKDF2-HMAC-SHA256 + AES-256-GCM` (`src/infrastructure/crypto/masterKey.ts`), cuentas compartidas/personales con aislamiento estricto por `viewerUserId` y registro de movimientos/transferencias (`src/features/transactions/`). Véase `proposal.md` para la motivación y el alcance del Slice 4.

Restricciones clave que condicionan este diseño:
1. **PWA offline-first en Android y Windows sin dependencias pesadas**: todo el procesamiento (compresión, cifrado, persistencia y visualización) debe ejecutarse en cliente con APIs estándar del navegador.
2. **Preparación directa para el Slice 5 (`encrypted-drive-sync`)**: los tickets no deben inflar los deltas ni snapshots de SQLite; sus bytes cifrados deben quedar listos para subirse y descargarse de forma perezosa como archivos inmutables `receipts/<uuid>.enc`.
3. **Privacidad "hogar de confianza" (Opción A)**: la clave maestra es compartida por el hogar, pero los controles de acceso en repositorios y servicios impiden cualquier fuga de cuentas personales ajenas.

## Goals / Non-Goals

**Goals:**
- Persistir metadatos de tickets en SQLite (`004_receipts`) y bytes cifrados en un almacén binario local separado (`ReceiptBlobStore`).
- Disponer de un sobre binario cifrado `AES-256-GCM` versionado, autenticado con AAD (`receipt:<id>`) y reutilizable directamente en Slice 5.
- Mantener la clave maestra derivada disponible en el dispositivo sin guardar la frase en texto plano ni obligar a reintroducirla en cada sesión (`KeyVault` con `CryptoKey` no exportable en IndexedDB).
- Garantizar testabilidad estricta (TDD) en Vitest con SQLite real y Web Crypto real, aislando únicamente las APIs de decodificación de imagen/Canvas y el almacenamiento IndexedDB tras interfaces limpias.

**Non-Goals:**
- Subida, descarga o sincronización remota de tickets con Google Drive (Slice 5).
- Soporte de PDF o múltiples fotos por movimiento.
- Rotación de clave maestra del hogar o re-cifrado masivo.

## Decisions

### 1. Tabla SQLite `receipts` (migración `004_receipts`) + blobs cifrados fuera de SQLite

**Decisión**: crear la tabla `receipts` en SQLite únicamente con metadatos e índice único parcial `WHERE is_deleted = 0`, y almacenar los bytes cifrados en un almacén independiente `ReceiptBlobStore` respaldado por IndexedDB (`huchapp-blobs`, object store `receipts`) con implementación en memoria (`createMemoryReceiptBlobStore`) para tests y fallback.

```sql
CREATE TABLE receipts (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES household(id),
  transaction_id TEXT NOT NULL REFERENCES transactions(id),
  mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size > 0),
  encrypted_byte_size INTEGER NOT NULL CHECK (encrypted_byte_size > 0),
  width INTEGER CHECK (width IS NULL OR width > 0),
  height INTEGER CHECK (height IS NULL OR height > 0),
  sha256 TEXT NOT NULL,
  local_status TEXT NOT NULL DEFAULT 'local_only'
    CHECK (local_status IN ('local_only', 'synced', 'pending_download')),
  is_deleted INTEGER NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1)),
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX idx_receipts_active_transaction
  ON receipts(transaction_id) WHERE is_deleted = 0;

CREATE INDEX idx_receipts_household_deleted
  ON receipts(household_id, is_deleted);
```

- **Alternativa considerada**: guardar el `BLOB` cifrado dentro de una columna de SQLite. Descartado porque engrosaría la base de datos SQLite y los snapshots de Slice 5, imposibilitando la descarga perezosa por archivo `receipts/<uuid>.enc`.
- **Alternativa considerada**: guardar blobs en OPFS directamente desde el Worker de SQLite. Descartado porque obliga a serializar binarios por `postMessage` con el Worker y deja de funcionar en navegadores sin OPFS; IndexedDB funciona en el hilo principal en todos los navegadores modernos y acepta `Uint8Array` nativamente.

### 2. Sobre binario cifrado `v1` (`AES-256-GCM` + AAD)

**Decisión**: implementar en `src/infrastructure/crypto/binaryCrypto.ts` un sobre binario autocontenido:
- Byte `0`: versión del formato (`0x01`).
- Bytes `1..12`: `IV` aleatorio de 12 bytes (`crypto.getRandomValues`).
- Bytes `13..N`: salida de `AES-256-GCM` (ciphertext + authentication tag de 16 bytes).
- `additionalData` (AAD): `TextEncoder.encode("receipt:" + receiptId)` para vincular criptográficamente cada blob a su UUID e impedir intercambios silenciosos de archivos entre movimientos.

- **Alternativa considerada**: guardar JSON Base64 con `{ iv, ciphertext }`. Descartado porque Base64 añade ~33% de sobrecoste de tamaño en fotos y almacenamiento local/nube.

### 3. Bóveda de clave maestra (`KeyVault`) con `CryptoKey` no exportable

**Decisión**: introducir `KeyVault` (`src/infrastructure/crypto/keyVault.ts`) con dos implementaciones:
- `createIndexedDbKeyVault()`: almacena el objeto `CryptoKey` (`extractable: false`, `AES-GCM`, `['encrypt', 'decrypt']`) mediante structured clone de IndexedDB bajo la clave `householdId`.
- `createMemoryKeyVault()`: usada en tests y como fallback cuando `indexedDB` no está disponible.

Flujo de vida de la clave:
1. En `householdService.setupHousehold`: además de crear el testigo `key_check_*`, deriva la `CryptoKey` y la guarda en `KeyVault`.
2. Nuevo método `householdService.unlockMasterKey(passphrase)` y `householdService.hasUnlockedMasterKey()`: si un dispositivo se actualizó desde el Slice 3 (hogar ya creado en SQLite pero sin entrada en `KeyVault`), la UI muestra un diálogo/tarjeta de desbloqueo único solicitando la frase maestra; se verifica contra `key_check_*` y, si es válida, se persiste la `CryptoKey` en `KeyVault`.
3. `receiptService` recibe un proveedor de clave (`getMasterKey(householdId)`) para cifrar y descifrar.

- **Alternativa considerada**: pedir la frase maestra en cada inicio de sesión junto al PIN. Descartado porque empeora drásticamente la experiencia diaria (el objetivo del PIN es entrar en 2 segundos) y no aporta seguridad extra frente a almacenar la `CryptoKey` no exportable en IndexedDB en el mismo dispositivo.

### 4. Compresión en cliente inyectable (`ImageCompressor`)

**Decisión**: definir una interfaz `ImageCompressor`:
```ts
export interface CompressedImage {
  bytes: Uint8Array;
  mimeType: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
}

export interface ImageCompressor {
  compress(file: Blob): Promise<CompressedImage>;
}
```
- **Validación previa** (función pura compartida): valida `file.type.startsWith('image/')` y `file.size > 0 && file.size <= 15 * 1024 * 1024`.
- **Cálculo de dimensiones** (función pura `computeTargetDimensions(w, h, maxEdge = 1600)`): escala proporcionalmente sin agrandar imágenes pequeñas.
- **Implementación navegador (`createBrowserImageCompressor`)**: decodifica con `createImageBitmap` (con fallback a `HTMLImageElement` + `Object URL`), dibuja en `HTMLCanvasElement`, intenta exportar en `image/webp` y, si el navegador devuelve `image/png` (sin soporte WebP), usa `image/jpeg`. Recorre niveles de calidad `[0.82, 0.68, 0.55, 0.42]` hasta quedar bajo `250 KB` (y si aún supera `512 KB`, reduce escala a `1200 px` con calidad `0.55`, rechazando solo si el resultado final excediera `512 KB`).
- **Tests**: la lógica de validación, cálculo de dimensiones y bucle de calidad se prueba unitariamente con adaptadores deterministas, mientras que `receiptService` se prueba con SQLite real + Web Crypto real + compresor determinista.

### 5. Ciclo de vida de adjuntos, reemplazo inmutable y baja en cascada

**Decisión**:
- **Máximo un ticket activo por movimiento**: garantizado tanto a nivel de servicio como por el índice único parcial SQLite `idx_receipts_active_transaction`.
- **Reemplazo**: nunca se sobrescribe el mismo `receiptId` ni su archivo `receipts/<id>.enc`. Al reemplazar, en una transacción SQLite se marca el ticket anterior con `is_deleted = 1, revision = revision + 1`, se inserta el nuevo registro con nuevo UUID, se escribe el nuevo blob en `ReceiptBlobStore` (antes de hacer commit en SQLite, limpiándolo si falla SQLite) y tras el commit se elimina el blob local anterior.
- **Orden seguro de escritura**: `comprimir -> cifrar -> put(newId, encrypted) -> tx SQLite (soft-delete anterior + insert nuevo) -> delete(oldId)`. Si falla la transacción SQLite, se ejecuta `delete(newId)` en rollback para no dejar blobs huérfanos.
- **Baja en cascada**: `transactionService.deleteTransaction` marca `is_deleted = 1` tanto en `transactions` como en el ticket activo de `receipts` dentro de la misma transacción SQLite, y luego limpia el blob local si existe.
- **Proyección en listados**: `transactionRepository` añade `LEFT JOIN receipts r ON r.transaction_id = t.id AND r.is_deleted = 0` para devolver `receiptId: string | null` en `VisibleTransaction` sin consultas N+1.

### 6. Privacidad, captura multiplataforma y visor

- **Acceso de lectura (`getReceiptImage`)**: comprueba que el movimiento sea visible para `viewerUserId` mediante `findVisibleTransactionById`. Si no existe o pertenece exclusivamente a cuentas personales ajenas, lanza el error genérico `'El ticket no existe o no tienes acceso.'`.
- **Acceso de escritura (`attachReceipt`, `deleteReceipt`)**: exige `visibleTx.canMutate === true` (acceso a todas las cuentas involucradas en el movimiento). En transferencias mixtas (cuenta personal ajena + compartida), otro conviviente puede ver el ticket si ve la transferencia, pero no modificarlo ni borrarlo.
- **UI Android + Windows**: en `TransactionsPanel` (alta y detalle/visor) se ofrecen dos disparadores accesibles sobre inputs ocultos/etiquetados:
  - **"Tomar foto"** (`<input type="file" accept="image/*" capture="environment">`, abre cámara trasera en Android).
  - **"Elegir imagen"** (`<input type="file" accept="image/*">`, abre explorador en Windows o galería/cámara en Android).
- **Visor modal (`ReceiptViewerModal`)**: descifra los bytes en memoria, crea `URL.createObjectURL(new Blob([bytes], { type: mimeType }))`, muestra la imagen junto a tamaño/formato y acciones de reemplazo/eliminación (si `canMutate`), y revoca siempre la `Object URL` en el cleanup de `useEffect` al cerrar o desmontar.

## Risks / Trade-offs

- **[Dispositivos existentes actualizados desde Slice 3 sin clave en `KeyVault`]** → La UI detecta `!hasUnlockedMasterKey` al intentar adjuntar o visualizar un ticket y ofrece un formulario inline para introducir la frase maestra una única vez, verificándola contra `household.key_check_*` antes de guardarla en `KeyVault`.
- **[Almacenamiento IndexedDB eviccionado por el sistema operativo en modo privado o sin cuota]** → Si falta el blob local para un registro `local_only`, el servicio devuelve un error legible indicando que la imagen local no está disponible en este dispositivo (y en Slice 5 se podrá re-descargar si su estado es `synced` / `pending_download`).
- **[Fugas de memoria por `Object URL` al abrir varios tickets]** → `ReceiptViewerModal` gestiona la creación y revocación de `URL.createObjectURL` dentro de un `useEffect` con cleanup garantizado en cierre y desmontaje.
- **[Diferencias de soporte `image/webp` en Canvas entre navegadores]** → El compresor inspecciona el `blob.type` real devuelto por `canvas.toBlob`; si no es `image/webp`, cae automáticamente a `image/jpeg`.

## Migration Plan

- La migración `004_receipts` es estrictamente aditiva (solo añade la tabla `receipts` y sus índices) y se aplica automáticamente al arrancar la app mediante `runMigrations`.
- No altera filas existentes en `household`, `users`, `accounts`, `categories` ni `transactions`.
- Rollback seguro: en caso de revertir antes de mergear, no afecta a los datos previos de Slice 1–3.
