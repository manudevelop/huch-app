# Proposal

## Why

Actualmente todas las acciones de eliminación o baja en HuchApp se ejecutan inmediatamente con un solo clic o toque, sin pedir confirmación previa. En una PWA usada tanto en móvil Android como en escritorio Windows, esto expone al usuario a pérdidas accidentales de registros que no pueden recuperarse desde la interfaz (movimientos, tickets adjuntos, planificaciones, ocurrencias omitidas, presupuestos o convivientes desactivados).

## What Changes

- Se establece el principio transversal de que **toda acción de eliminación o baja que no pueda recuperarse desde la interfaz exige confirmación explícita previa**, mientras que las bajas recuperables (`Archivar cuenta`, `Archivar categoría` y `Pausar planificación`) siguen siendo inmediatas.
- Se introduce un componente reutilizable y accesible de diálogo de confirmación (`ConfirmDialog`) en `src/shared/ui/ConfirmDialog.tsx` con `role="alertdialog"`, `aria-modal="true"`, `aria-labelledby`, `aria-describedby`, foco inicial en la opción segura (`Cancelar`), soporte de cierre con `Escape` o clic en el fondo externo, bloqueo durante el procesamiento y visualización de errores dentro del propio diálogo.
- Se protege con `ConfirmDialog` las 6 acciones irreversibles desde la interfaz, mostrando contexto identificativo del registro y avisos de consecuencias clave:
  - **Eliminar movimiento** (`TransactionsPanel`): muestra título/descripción, importe y cuenta, y advierte explícitamente si el movimiento tiene un ticket adjunto que también se eliminará en cascada.
  - **Eliminar ticket** (`ReceiptViewerModal`): se superpone limpiamente sobre el visor de tickets, aclara que el movimiento se conserva y mantiene el visor abierto si se cancela.
  - **Eliminar planificación** (`ScheduledPanel`): muestra el nombre de la regla y aclara que los movimientos ya confirmados se conservan en el historial.
  - **Omitir ocurrencia pendiente** (`ScheduledPanel`): muestra el nombre y fecha orientativa, advirtiendo de que la ocurrencia no se contabilizará ni volverá a mostrarse como pendiente.
  - **Eliminar presupuesto** (`BudgetsPanel`): muestra el nombre del presupuesto y aclara que los movimientos asociados no se ven afectados.
  - **Desactivar conviviente** (`MembersPanel`): muestra el nombre del miembro y advierte específicamente si el usuario está a punto de desactivarse a sí mismo (lo que cerrará su sesión inmediatamente).

### Fuera de alcance

- Las acciones recuperables desde la interfaz (`Archivar cuenta`, `Archivar categoría` / subcategoría y `Pausar planificación`) mantienen su ejecución inmediata sin confirmación.
- Limpiar un archivo local de ticket aún no guardado (botón `Quitar` en el formulario de alta) no corresponde a un registro persistido y queda fuera de alcance.
- No se implementa papelera de reciclaje, botón de «Deshacer» (undo) ni reactivación de convivientes desactivados.
- No se modifican el esquema SQLite, los servicios de dominio, el cifrado ni la sincronización.

## Capabilities

### New Capabilities
- `destructive-action-confirmation`: Protección unificada mediante diálogo modal accesible (`ConfirmDialog`) para cualquier acción de eliminación o baja irreversible desde la UI en HuchApp.

### Modified Capabilities
<!-- Ninguna capacidad existente cambia sus requisitos de dominio. -->

## Impact

- **UI compartida**: nuevo componente `src/shared/ui/ConfirmDialog.tsx` y sus pruebas unitarias `src/shared/ui/ConfirmDialog.test.tsx`.
- **Paneles y visor afectados**: actualización de `TransactionsPanel.tsx`, `ReceiptViewerModal.tsx`, `ScheduledPanel.tsx`, `BudgetsPanel.tsx` y `MembersPanel.tsx` para solicitar confirmación antes de invocar sus callbacks destructivos (`onDeleteTransaction`, `onDeleteReceipt`, `onDeleteRule`, `onSkipOccurrence`, `onDeleteBudget`, `onDeactivateMember`).
- **Pruebas automatizadas**: adaptación y ampliación en TDD de `TransactionsPanel.test.tsx`, `ReceiptViewerModal.test.tsx`, `ScheduledPanel.test.tsx`, `BudgetsPanel.test.tsx`, `MembersPanel.test.tsx` y `App.test.tsx` para verificar apertura de confirmación, cancelación sin mutación, ejecución tras confirmar, mensajes contextuales y manejo de errores.
