# Proposal

## Why

Actualmente las 6 pestañas principales de HuchApp (`Movimientos`, `Pendientes`, `Presupuestos`, `Cuentas`, `Categorías` y `Hogar`) muestran su formulario de alta desplegado de forma permanente en pantalla. Esto empuja hacia abajo los listados principales (especialmente en móvil Android, donde formularios como `Nuevo presupuesto` o `Nueva planificación` ocupan gran parte del viewport) y añade ruido visual cuando el usuario solo quiere consultar saldos, historial o seguimiento.

## What Changes

- Se introduce un componente reutilizable y accesible de diálogo modal (`Modal`) para alojar los formularios de creación de registros con cabecera fija, desplazamiento interno para formularios largos y cierre mediante botón, tecla `Escape` o clic fuera del diálogo.
- Se mueven a modal los formularios de alta de las 6 pestañas principales, ocultándolos de la vista principal hasta que el usuario pulse la acción de añadir:
  - `Movimientos`: botón contextual **+ Añadir movimiento** y modal **Nuevo movimiento**.
  - `Pendientes`: botón contextual **+ Nueva planificación** y modal **Nueva planificación**.
  - `Presupuestos`: botón contextual **+ Nuevo presupuesto** y modal **Nuevo presupuesto**.
  - `Cuentas`: botón contextual **+ Nueva cuenta** y modal **Nueva cuenta**.
  - `Categorías`: botón contextual **+ Nueva categoría** y modal **Nueva categoría principal**.
  - `Hogar`: botón contextual **+ Añadir conviviente** y modal **Añadir conviviente**.
- En viewports móviles (Android), cada pestaña ofrece además un botón flotante (FAB `+`) fijo en la esquina inferior derecha sincronizado con la misma acción de alta de la pestaña activa, con espacio inferior suficiente en el contenedor principal para no tapar el último elemento del listado.
- Los errores de validación o guardado de un alta se muestran dentro de la propia modal sin perder los datos introducidos; al guardarse con éxito, la modal se cierra automáticamente, reinicia su formulario y muestra el mensaje de confirmación en la vista principal.
- En pestañas que requieren al menos una cuenta activa (`Movimientos`, `Pendientes` y `Presupuestos`), cuando no existe ninguna cuenta activa se muestra el aviso orientativo en pantalla y se deshabilita la apertura de la modal (ocultando también el FAB móvil).

### Fuera de alcance

- Los formularios inline existentes de edición de registros (`Movimientos`, `Pendientes`, `Presupuestos`, `Cuentas`), renombrado/alta de subcategorías en `Categorías`, cambios de PIN/renombrado en `Hogar` y la confirmación inline de ocurrencias en `Pendientes` no se migran a modal en este slice.
- El visor de tickets ([ReceiptViewerModal.tsx](file:///c:/.vp/huch-app/src/features/receipts/ReceiptViewerModal.tsx)) no cambia su comportamiento ni su interfaz.
- No se introducen cambios en el esquema SQLite, servicios de dominio, cifrado ni sincronización en la nube.

## Capabilities

### New Capabilities
- `creation-modals`: Flujo unificado de creación de registros mediante diálogos modales accesibles activados desde botones contextuales y botón flotante móvil (FAB) en las 6 pestañas principales de HuchApp.

### Modified Capabilities
<!-- Ninguna capacidad existente cambia sus requisitos funcionales. -->

## Impact

- **UI compartida**: nuevo componente `src/shared/ui/Modal.tsx` (y sus pruebas unitarias) y ajuste de padding inferior móvil en `src/app/App.tsx`.
- **Paneles de dominio**: actualización de `TransactionsPanel.tsx`, `ScheduledPanel.tsx`, `BudgetsPanel.tsx`, `AccountsPanel.tsx`, `CategoriesPanel.tsx` y `MembersPanel.tsx` para encapsular sus formularios de alta en `Modal` tras botones contextuales + FAB móvil.
- **Pruebas automatizadas**: adaptación de los tests de integración/UI (`App.test.tsx` y los `*.test.tsx` de cada panel) para abrir primero la modal antes de completar el alta, además de nuevas pruebas específicas de apertura, validación dentro de modal, cierre (`Escape`, backdrop, `Cancelar`), cierre automático tras guardado y FAB móvil.
