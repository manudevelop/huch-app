# Proposal

## Why

Los convivientes necesitan adjuntar la foto del ticket o comprobante de compra a sus movimientos (gastos, ingresos o transferencias) directamente desde la cámara en Android o el explorador de archivos en Windows, manteniendo la app ligera y garantizando que cada archivo se comprima y cifre localmente en el dispositivo antes de guardarse. Resolver esto ahora en un slice dedicado completa el registro de movimientos y deja el formato binario cifrado (`receipts/<uuid>.enc`) y el almacén de clave maestra listos para la sincronización perezosa en Google Drive del Slice 5.

## What Changes

- **Migración SQLite `004_receipts`**: nueva tabla `receipts` para metadatos del ticket (identificador UUID, referencia al movimiento, MIME, tamaño original comprimido y cifrado, dimensiones, hash SHA-256, estado de sincronización local `local_only | synced | pending_download`, baja lógica `is_deleted` y `revision`), con índice único parcial para garantizar como máximo un ticket activo por movimiento.
- **Cifrado binario local y bóveda de clave maestra (`KeyVault`)**:
  - Nuevas funciones de cifrado/descifrado binario `AES-256-GCM` con IV aleatorio por archivo y AAD vinculado al identificador del ticket (`receipt:<id>`), generando un sobre binario autocontenido listo para subirse como `receipts/<uuid>.enc`.
  - Bóveda local de la clave maestra del hogar (`KeyVault` sobre IndexedDB con fallback en memoria para entornos sin IndexedDB y tests) que persiste únicamente el objeto `CryptoKey` no exportable (`extractable: false`) derivado de la frase maestra (nunca la frase en texto plano), guardándolo al configurar el hogar o al desbloquearlo una sola vez en dispositivos creados antes de este slice.
- **Compresión de imágenes en cliente (`ImageCompressor`)**:
  - Validación de formato `image/*` y tamaño máximo de entrada (`15 MB`).
  - Redimensionado proporcional en cliente (lado mayor máximo `1600 px`) y compresión iterativa a `image/webp` (con fallback automático a `image/jpeg`) apuntando a un tamaño compacto (~`150–250 KB`, tope estricto `512 KB`).
- **Almacén local de blobs cifrados (`ReceiptBlobStore`)**:
  - Persistencia de los bytes cifrados fuera de SQLite (en IndexedDB bajo un almacén dedicado, con implementación en memoria para tests/fallback), manteniendo ligera la base de datos SQLite y desacoplada para la sincronización diferida del Slice 5.
- **Servicio y UI de tickets en `Movimientos`**:
  - Adjuntar un ticket opcional al crear un movimiento o sobre un movimiento existente desde cámara trasera en Android (`capture="environment"`) o selector de archivos/galería en Windows y Android.
  - Indicador visual de ticket adjunto en el listado de movimientos, visor modal bajo demanda (descifra y crea `Object URL` revocable al cerrar), reemplazo por nuevo UUID (baja lógica del anterior) y eliminación lógica del ticket.
  - Baja lógica en cascada del ticket activo al eliminar lógicamente un movimiento.
  - Aislamiento estricto de privacidad: los tickets de movimientos en cuentas personales ajenas son completamente invisibles e inaccesibles; en transferencias mixtas (cuenta personal ajena + cuenta compartida), el conviviente ajeno solo puede ver el ticket si la transferencia le es visible, nunca adjuntar, reemplazar ni eliminar.

### Fuera de alcance (Out of Scope)

- Sincronización remota con Google Drive, subida o descarga diferida de `receipts/<uuid>.enc` y resolución de conflictos (corresponden al Slice 5 `encrypted-drive-sync`).
- Múltiples adjuntos por movimiento o adjuntos no imagen (PDFs, documentos): en este slice se soporta una foto/imagen por movimiento (reemplazable).
- OCR / lectura automática de importes o fechas del ticket.
- Anotaciones, recorte manual o edición fotográfica avanzada.

## Capabilities

### New Capabilities
- `receipt-attachments`: Adjunto de foto de ticket por movimiento con captura desde cámara o archivo, compresión en cliente, cifrado local `AES-256-GCM` con la clave maestra del hogar, almacenamiento binario cifrado desacoplado de SQLite, visor bajo demanda, reemplazo/eliminación y control de privacidad para cuentas personales.

### Modified Capabilities
<!-- Ninguna capacidad existente cambia sus requisitos normativos en este slice. -->

## Impact

- **Base de datos**: `src/infrastructure/db/migrations.ts` (migración `004_receipts`).
- **Criptografía y almacenamiento local**: `src/infrastructure/crypto/` (cifrado binario `AES-256-GCM` y `KeyVault` de `CryptoKey` no exportable) y `src/infrastructure/storage/` (`ReceiptBlobStore` sobre IndexedDB + fallback en memoria).
- **Dominio y UI**: nuevo módulo `src/features/receipts/` (compresor, repositorio, servicio y visor modal), integración en `src/features/household/householdService.ts`, `src/features/transactions/` (`transactionRepository.ts`, `transactionService.ts`, `TransactionsPanel.tsx`), `src/app/appServices.ts` y `src/app/App.tsx`.
- **Dependencias**: sin nuevas librerías externas de producción; se utilizan únicamente APIs estándar del navegador (`Web Crypto`, `IndexedDB`, `Canvas`/`createImageBitmap`, `File`/`Blob`).
