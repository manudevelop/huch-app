# creation-modals Specification

## Purpose

Define el patrón unificado de creación de registros mediante diálogos modales accesibles en las seis pestañas principales de HuchApp, manteniendo los listados visibles de inmediato en Android y Windows y ofreciendo acceso rápido mediante botón contextual y botón flotante móvil.

## Requirements

### Requirement: Formularios de alta encapsulados en diálogo modal
La aplicación SHALL ocultar los formularios de creación de registros en la vista principal de cada una de las seis pestañas (`Movimientos`, `Pendientes`, `Presupuestos`, `Cuentas`, `Categorías` y `Hogar`) y abrir el formulario correspondiente dentro de un diálogo modal (`role="dialog"`, `aria-modal="true"`) solo cuando el usuario active su acción de añadir.

#### Scenario: Listado visible sin formulario fijo al abrir una pestaña
- **WHEN** el usuario entra en cualquiera de las seis pestañas principales de la aplicación
- **THEN** el listado o resumen de esa pestaña se muestra directamente en pantalla sin renderizar el formulario de alta de forma permanente

#### Scenario: Apertura de modal desde el botón contextual de añadir
- **WHEN** el usuario pulsa el botón contextual de añadir de la pestaña activa (por ejemplo, añadir movimiento, nueva planificación, nuevo presupuesto, nueva cuenta, nueva categoría o añadir conviviente)
- **THEN** la aplicación muestra un diálogo modal accesible identificado con el título del alta y el formulario completo listo para rellenar

#### Scenario: Cobertura uniforme en las seis pestañas principales
- **WHEN** el usuario navega por `Movimientos`, `Pendientes`, `Presupuestos`, `Cuentas`, `Categorías` y `Hogar`
- **THEN** cada pestaña expone su propio botón contextual de alta que abre la modal correspondiente a su tipo de registro

### Requirement: Acceso rápido móvil mediante botón flotante (FAB)
La aplicación SHALL ofrecer en viewports móviles un botón flotante de acción principal (`+`) en la esquina inferior derecha sincronizado con la creación de la pestaña activa, con espacio inferior reservado en el contenedor principal para evitar tapar los últimos elementos de los listados.

#### Scenario: Apertura de modal desde el botón flotante móvil
- **WHEN** el usuario pulsa el botón flotante `+` en un viewport móvil estando en una pestaña con alta disponible
- **THEN** se abre la misma modal de creación que desde el botón contextual de esa pestaña

#### Scenario: Ocultación del botón flotante mientras la modal está abierta
- **WHEN** la modal de creación se encuentra abierta
- **THEN** el botón flotante móvil no interfiere ni se muestra superpuesto al formulario activo

### Requirement: Cierre, accesibilidad y desplazamiento interno del diálogo modal
La modal de creación SHALL permitir cerrarse de forma predecible mediante botón de cierre, botón `Cancelar`, tecla `Escape` o clic sobre el fondo externo, y SHALL mantener cabecera fija con contenido desplazable verticalmente para formularios extensos en pantallas estrechas.

#### Scenario: Cierre de la modal con la tecla Escape o botón Cancelar
- **WHEN** el usuario pulsa la tecla `Escape`, el botón de cierre o el botón `Cancelar` con la modal abierta y sin una operación en curso
- **THEN** la modal se cierra sin crear ningún registro y devuelve la vista al listado de la pestaña

#### Scenario: Cierre de la modal haciendo clic fuera del diálogo
- **WHEN** el usuario hace clic sobre el fondo semitransparente externo al diálogo mientras no hay una operación en curso
- **THEN** la modal se cierra sin crear ningún registro

#### Scenario: Bloqueo de cierre accidental durante el guardado
- **WHEN** el usuario envía el formulario y la operación de guardado está en curso
- **THEN** el diálogo evita cerrarse por `Escape` o clic externo hasta que la operación finalice

### Requirement: Manejo de errores y cierre automático tras guardado exitoso
La modal de creación SHALL mostrar los errores de validación o guardado dentro del propio diálogo preservando los valores introducidos, y SHALL cerrarse automáticamente al completarse el alta mostrando la confirmación en la vista principal.

#### Scenario: Error de validación mantenido dentro de la modal
- **WHEN** el usuario intenta guardar un registro con datos inválidos o incompletos dentro de la modal
- **THEN** la modal permanece abierta, muestra el mensaje de error accesible dentro del diálogo y conserva los valores escritos por el usuario

#### Scenario: Guardado exitoso con cierre automático y reinicio del formulario
- **WHEN** el usuario completa y guarda un registro válido desde la modal
- **THEN** el registro se persiste, la modal se cierra automáticamente, el listado refleja el nuevo registro, se muestra un aviso de confirmación en la vista principal y al reabrir la modal el formulario aparece limpio

### Requirement: Estado sin cuentas activas en pestañas dependientes de cuenta
En las pestañas que requieren al menos una cuenta activa para crear registros (`Movimientos`, `Pendientes` y `Presupuestos`), la aplicación SHALL mostrar un aviso orientativo y deshabilitar la acción de añadir cuando no exista ninguna cuenta activa visible para el usuario.

#### Scenario: Sin cuentas activas en Movimientos, Pendientes o Presupuestos
- **WHEN** el usuario autenticado no tiene ninguna cuenta activa visible y accede a `Movimientos`, `Pendientes` o `Presupuestos`
- **THEN** la interfaz muestra un aviso indicando que debe crear primero una cuenta en `Cuentas`, deshabilita el botón contextual de añadir y no muestra el botón flotante móvil
