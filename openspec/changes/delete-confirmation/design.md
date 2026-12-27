# Design

## Context

Tras fusionarse `creation-modals-ui`, HuchApp dispone de un primitivo `Modal` (`src/shared/ui/Modal.tsx`) usado para los formularios de alta y del visor `ReceiptViewerModal` (`src/features/receipts/ReceiptViewerModal.tsx`), ambos renderizados con overlay `fixed inset-0 z-50`. Sin embargo, las 6 acciones irreversibles desde la interfaz (`Eliminar` movimiento, `Eliminar ticket`, `Eliminar` planificación, `Omitir` pendiente, `Eliminar` presupuesto y `Desactivar` conviviente) siguen ejecutándose en el primer clic sin confirmación previa. Véase `proposal.md` para la motivación y el alcance.

Restricciones relevantes:
- Target: PWA mobile-first en Android y escritorio en Windows, Tailwind CSS v4, sin dependencias nuevas de UI.
- Compatibilidad total con Vitest + Testing Library en jsdom (sin depender de `HTMLDialogElement.prototype.showModal`).
- No alterar firmas de servicios ni props `onDelete*` / `onSkipOccurrence` / `onDeactivateMember` desde `App.tsx`.
- Privacidad de hogar de confianza: al cerrar sesión (`lockSession`) o cambiar de pestaña, cualquier confirmación pendiente se desmonta con su panel.

## Goals / Non-Goals

**Goals:**
- Crear un componente reutilizable y accesible `ConfirmDialog` en `src/shared/ui/ConfirmDialog.tsx` con `role="alertdialog"`, `aria-modal="true"`, `aria-labelledby`, `aria-describedby`, foco inicial en `Cancelar`, soporte de `Escape` y clic en backdrop, bloqueo de cierre mientras `busy` está activo y visualización de `error` inline.
- Soportar apilamiento seguro sobre `ReceiptViewerModal` (`z-[60]` frente a `z-50` del visor) sin cerrar el visor al cancelar y restaurando correctamente el `overflow` del `body`.
- Integrar `ConfirmDialog` en los 5 componentes de UI afectados (`TransactionsPanel`, `ReceiptViewerModal`, `ScheduledPanel`, `BudgetsPanel` y `MembersPanel`) encapsulando localmente el registro pendiente de confirmación (`pendingDelete*` / `confirming*`) y su error (`confirmError`).

**Non-Goals:**
- No modificar `AccountsPanel`, `CategoriesPanel` ni el botón `Pausar` de `ScheduledPanel`, ya que son acciones recuperables en UI.
- No introducir un proveedor global/contexto de confirmación ni un hook imperativo `confirm()` basado en promesas: el estado declarativo por componente mantiene el flujo explícito, predecible en React y trivial de probar en cada panel aislado.
- No sustituir ni refactorizar `Modal.tsx`: `ConfirmDialog` es un primitivo específico para `alertdialog` destructivos con layout compacto, foco inicial seguro y `z-[60]`.

## Decisions

### 1. Componente dedicado `ConfirmDialog` en `src/shared/ui/ConfirmDialog.tsx`
- **Decisión**: Implementar `ConfirmDialog` como componente controlado propio (no envolviendo `Modal.tsx`) con la interfaz:
  - `isOpen: boolean`
  - `title: string`
  - `description: ReactNode`
  - `warning?: ReactNode` (bloque destacado opcional para efectos en cascada o cierre de sesión)
  - `confirmLabel: string` (ej. `"Eliminar movimiento"`, `"Eliminar ticket"`, `"Omitir pendiente"`, `"Desactivar conviviente"`)
  - `cancelLabel?: string` (por defecto `"Cancelar"`)
  - `busy?: boolean`
  - `error?: string | null`
  - `onConfirm: () => void | Promise<void>`
  - `onCancel: () => void`
- **Comportamiento técnico**:
  - Usa `role="alertdialog"`, `aria-modal="true"`, `aria-labelledby` (al título) y `aria-describedby` (al contenedor de mensaje/aviso).
  - Usa `useRef<HTMLButtonElement>` sobre el botón `Cancelar` para mover el foco automáticamente al abrirse (`useEffect` cuando `isOpen` pasa a `true`), evitando que pulsar `Enter` o un doble toque confirme por accidente.
  - Renderiza con `z-[60]` para quedar siempre por encima de `ReceiptViewerModal` (`z-50`) y cualquier otra modal.
  - Escucha `keydown` en `window` en fase de captura (`capture: true`): si `event.key === 'Escape'`, detiene la propagación (`stopPropagation()`) y llama a `onCancel()` solo si `!busy`. Así, cuando se abre sobre otra modal, `Escape` cierra únicamente la confirmación.
  - Bloquea `document.body.style.overflow = 'hidden'` mientras está abierto y restaura exactamente el valor previo al cerrarse o desmontarse (si `ReceiptViewerModal` ya estaba abierto, mantiene intacto el estado anterior).
  - Muestra `error` con `role="alert"` dentro del diálogo; mientras `busy === true`, deshabilita `Cancelar` y el botón destructivo e ignora `Escape` y clic en backdrop.
- **Alternativas consideradas**:
  - Reutilizar `Modal.tsx` añadiendo props `role`, `zIndexClass`, `describedBy` y foco inicial: sobrecargaría `Modal.tsx` con responsabilidades de `alertdialog` y acoplaría cambios futuros de formularios con confirmaciones destructivas.
  - `window.confirm()`: mala UX en PWA/Android, no personalizable, bloquea el hilo principal y no permite destacar avisos como tickets en cascada.

### 2. Estado declarativo local en cada componente afectado
- **Decisión**: Cada uno de los 5 componentes guarda en estado local el objeto pendiente de confirmación y su `confirmError`:
  - `TransactionsPanel`: `pendingDeleteTx: VisibleTransaction | null` (permite mostrar descripción/concepto, importe formateado, cuenta y comprobar `tx.receiptId !== null` para el aviso de ticket en cascada).
  - `ReceiptViewerModal`: `isConfirmDeleteOpen: boolean` + `deleteError: string | null` (el botón `Eliminar ticket` abre `ConfirmDialog`; si falla, muestra el error dentro del diálogo; si confirma con éxito, `onDeleteReceipt` cierra el visor desde `TransactionsPanel`).
  - `ScheduledPanel`: unión discriminada `pendingAction: { kind: 'delete-rule'; rule: VisibleScheduledRule } | { kind: 'skip-occurrence'; occurrence: PendingOccurrence } | null`, renderizando un único `ConfirmDialog` según el tipo de acción.
  - `BudgetsPanel`: `pendingDeleteBudget: BudgetProgress | null`.
  - `MembersPanel`: `pendingDeactivateMember: Member | null` (compara `member.id === currentUser.id` para añadir el aviso de cierre de sesión inmediato).
- **Motivo**: No introduce cambios en `App.tsx` ni en los servicios; mantiene cada panel autónomo y consistente con el patrón ya aplicado en `creation-modals-ui`.
- **Alternativas consideradas**:
  - Contexto global `ConfirmProvider` en `App.tsx`: obligaría a envolver todos los tests unitarios de paneles en un provider extra y rompería el aislamiento de pruebas de cada componente.

### 3. Distinción clara de botones para accesibilidad y tests
- **Decisión**: Los botones destructivos del diálogo usan etiquetas específicas y claras (`Eliminar movimiento`, `Eliminar ticket`, `Eliminar planificación`, `Omitir pendiente`, `Eliminar presupuesto`, `Desactivar conviviente`) con estilos de peligro (`bg-rose-700 text-white hover:bg-rose-800`), mientras que los disparadores en listas mantienen sus `aria-label` existentes (`Eliminar <título>`, `Omitir <nombre>`, `Desactivar a <nombre>`, etc.).
- **Motivo**: Mejora la claridad para el usuario (sabe exactamente qué acción está confirmando) y evita colisiones de selector en Testing Library entre el botón de la fila y el botón dentro del `alertdialog`.

## Risks / Trade-offs

- **[Tests existentes hacían clic único en Eliminar / Omitir / Desactivar]** → En fase TDD se actualizarán las pruebas existentes de los 5 componentes y `App.test.tsx` para confirmar dentro del `alertdialog`, añadiendo además casos explícitos de cancelación (sin mutación), mensajes contextuales (ticket en cascada, auto-desactivación) y manejo de errores dentro del diálogo.
- **[Confirmación apilada sobre `ReceiptViewerModal`]** → El uso de `z-[60]` y `Escape` en fase de captura con `stopPropagation()` garantiza que cerrar/cancelar la confirmación nunca cierre el visor subyacente ni deje el scroll roto.
- **[Error cuando falla la operación destructiva]** → Al mantener el diálogo abierto con `confirmError` (`role="alert"`), el usuario entiende de inmediato por qué no se borró el registro y puede reintentar o cancelar sin perder contexto.
