# Spec Delta

## MODIFIED Requirements

### Requirement: Inicialización offline de base de datos SQLite local
El sistema SHALL inicializar una base de datos SQLite local en el dispositivo sin requerir conectividad de red ni cabeceras de aislamiento cruzado (COOP/COEP), conservando los datos entre recargas y cierres de la aplicación, preservando intacto el almacenamiento OPFS ante cualquier fallo de inicialización y evitando degradar silenciosamente a memoria cuando OPFS esté bloqueado por otra pestaña o ventana abierta.

#### Scenario: Arranque offline con datos previos
- **WHEN** el usuario reabre la aplicación sin conexión tras haber guardado información del hogar
- **THEN** el sistema abre la base de datos SQLite persistida en el dispositivo y recupera el estado guardado sin pérdida de datos

#### Scenario: Bloqueo transitorio de OPFS durante redirección o recarga
- **WHEN** el pool OPFS devuelve un error de bloqueo temporal al reabrir la aplicación tras una navegación rápida o redirección
- **THEN** el sistema preserva los archivos OPFS sin eliminarlos, reintenta la inicialización con esperas breves y recupera la base de datos persistida en cuanto el bloqueo se libera

#### Scenario: OPFS bloqueado de forma persistente por otra pestaña o ventana
- **WHEN** OPFS está disponible en el navegador pero permanece bloqueado por otra instancia abierta tras agotar los reintentos
- **THEN** el sistema preserva intacto el almacenamiento OPFS, no cae en silencio a una base de datos vacía en memoria y muestra un error recuperable indicando al usuario que cierre otras pestañas de HuchApp y pulse reintentar

#### Scenario: Entorno sin almacenamiento persistente OPFS
- **WHEN** la aplicación se ejecuta en un entorno donde el navegador no soporta las APIs de almacenamiento persistente OPFS
- **THEN** el sistema recurre de forma controlada a una instancia SQLite en memoria y notifica que la persistencia en disco no está activa

## ADDED Requirements

### Requirement: Liberación ordenada del almacenamiento local al abandonar la aplicación
El sistema SHALL cerrar la conexión SQLite local y liberar los manejadores exclusivos de OPFS de forma ordenada antes de iniciar una redirección externa de página o al ocultarse definitivamente el documento.

#### Scenario: Cierre limpio antes de una redirección externa
- **WHEN** la aplicación se dispone a navegar fuera del documento actual (como el inicio de autorización OAuth)
- **THEN** el cliente SQLite cierra previamente la conexión y libera los manejadores de OPFS para que el regreso a la aplicación pueda reabrir la base persistida sin colisiones de bloqueo
