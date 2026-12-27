# Tasks

## 1. Git Flow y preparación del slice

- [x] 1.1 Crear la GitHub Issue del Slice 4 (`receipt-attachments`) en `manudevelop/huch-app` y crear la rama `feature/receipt-attachments` desde `develop` actualizado; verificar con `git branch --show-current` y el número de issue registrado.

## 2. Cifrado binario, bóveda de clave maestra y almacén local de blobs (TDD)

- [x] 2.1 Escribir tests unitarios (RED) en `src/infrastructure/crypto/binaryCrypto.test.ts` cubriendo cifrado/descifrado `AES-256-GCM` v1 con IV aleatorio, hash SHA-256, detección de bytes alterados, clave incorrecta y AAD distinto; implementar `src/infrastructure/crypto/binaryCrypto.ts` hasta pasar todos los tests (GREEN).
- [x] 2.2 Escribir tests unitarios (RED) en `src/infrastructure/crypto/keyVault.test.ts` y `src/infrastructure/storage/receiptBlobStore.test.ts` cubriendo almacenamiento/lectura/borrado de `CryptoKey` en `KeyVault` y de blobs cifrados en `ReceiptBlobStore`; implementar `src/infrastructure/crypto/keyVault.ts` (IndexedDB + fallback memoria) y `src/infrastructure/storage/receiptBlobStore.ts` (IndexedDB + fallback memoria) hasta pasar los tests (GREEN).
- [x] 2.3 Extender los tests de `src/features/household/householdService.test.ts` (RED) para verificar que `setupHousehold` persiste la `CryptoKey` no exportable en `KeyVault` y que `unlockMasterKey`/`hasUnlockedMasterKey` desbloquean y rechazan frases maestras inválidas; implementar el soporte en `src/features/household/householdService.ts` y verificar con `npm test` (GREEN).

## 3. Migración SQLite `004_receipts` y compresión de imágenes en cliente (TDD)

- [x] 3.1 Añadir tests (RED) en `src/infrastructure/db/migrations.test.ts` verificando la tabla `receipts`, sus restricciones (`byte_size > 0`, `local_status`) y el índice único parcial que impide dos tickets activos en el mismo movimiento pero permite uno activo tras baja lógica del anterior; implementar la migración `004_receipts` en `src/infrastructure/db/migrations.ts` y verificar con `npm test` (GREEN).
- [x] 3.2 Escribir tests unitarios (RED) en `src/features/receipts/imageCompressor.test.ts` validando rechazo de MIME no imagen, archivos vacíos y archivos > `15 MB`, cálculo proporcional de dimensiones (máx. `1600 px` sin agrandar imágenes pequeñas), descenso iterativo de calidad hasta cumplir el tope `512 KB` y fallback `image/webp` -> `image/jpeg`; implementar `src/features/receipts/imageCompressor.ts` y verificar con `npm test` (GREEN).

## 4. Repositorio, servicio de tickets e integración con movimientos (TDD)

- [x] 4.1 Escribir tests de integración con SQLite real y Web Crypto real (RED) en `src/features/receipts/receiptService.test.ts` cubriendo: adjunto cifrado en `ReceiptBlobStore` (verificando que el blob almacenado no coincide con el plaintext), descarga/descifrado íntegro, reemplazo con nuevo UUID + baja lógica y limpieza del blob anterior, eliminación lógica del ticket, error controlado cuando falta la clave en `KeyVault` o el blob local, aislamiento total en cuentas personales ajenas y solo lectura para convivientes ajenos en transferencias mixtas; implementar `src/features/receipts/receiptRepository.ts` y `src/features/receipts/receiptService.ts` hasta pasar todos los tests (GREEN).
- [x] 4.2 Extender `src/features/transactions/transactionService.test.ts` (RED) verificando que `VisibleTransaction` expone `receiptId` mediante `LEFT JOIN` y que `deleteTransaction` aplica baja lógica en cascada al ticket activo y limpia su blob local; actualizar `src/features/transactions/transactionRepository.ts`, `src/features/transactions/transactionService.ts` y `src/app/appServices.ts` y verificar con `npm test` (GREEN).

## 5. Interfaz de usuario: captura, visor modal y desbloqueo de clave maestra (TDD)

- [x] 5.1 Escribir tests de componente (RED) en `src/features/receipts/ReceiptViewerModal.test.tsx` cubriendo visualización de imagen descifrada, revocación de `URL.revokeObjectURL` al cerrar/desmontar, botones de reemplazo/eliminación visibles solo si `canMutate` es `true`, y estados de carga/error; implementar `src/features/receipts/ReceiptViewerModal.tsx` hasta pasar los tests (GREEN).
- [x] 5.2 Extender `src/features/transactions/TransactionsPanel.test.tsx` y `src/app/App.test.tsx` (RED) cubriendo: controles de cámara (`capture="environment"`) y selector de archivo (`accept="image/*"`) en alta y edición, indicador/botón "Ver ticket" en movimientos con ticket, desbloqueo de clave maestra cuando no está en `KeyVault` y flujo completo en `App` respetando privacidad al cambiar de usuario; actualizar `src/features/transactions/TransactionsPanel.tsx` y `src/app/App.tsx` hasta pasar todos los tests (GREEN).

## 6. Verificación integral y entrega por Pull Request

- [x] 6.1 Ejecutar `npm run typecheck`, `npm test` y `npm run build` asegurando cero errores y compilación PWA limpia con todos los tests verdes.
- [ ] 6.2 Hacer commit de los cambios en `feature/receipt-attachments`, subir la rama a `origin`, abrir la Pull Request hacia `develop` con `Closes #<issue>` y verificar con `gh pr checks` que GitHub Actions CI pase en verde.

## Workflow follow-up

- Tras la fusión de la PR en `develop`, archivar el cambio con `/openspec-archive-change` en una rama `chore/archive-receipt-attachments` actualizando también el estado del Slice 4 en `README.md` y entregarlo por PR a `develop`.
