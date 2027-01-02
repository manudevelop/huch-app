# local-backup-restore Specification

## Purpose

Permite exportar y restaurar copias de seguridad locales del hogar en un fichero único cifrado de extremo a extremo con la clave maestra del hogar, incluyendo todas las entidades financieras y los tickets locales cifrados, tanto en cualquier momento desde la aplicación como al iniciarla sin un hogar configurado.

## ADDED Requirements

### Requirement: Exportación local de copia de seguridad cifrada del hogar
El sistema SHALL permitir exportar en cualquier momento una copia de seguridad local del hogar en un fichero único (`.huchbackup`) cifrado de extremo a extremo con la clave maestra del hogar, incluyendo el estado completo de SQLite y los blobs cifrados de todos los tickets activos almacenados localmente, sin exponer datos financieros ni nombres del hogar en texto plano en la cabecera del fichero.

#### Scenario: Exportación exitosa con clave maestra desbloqueada
- **WHEN** un miembro autenticado solicita descargar una copia de seguridad local con la clave maestra desbloqueada
- **THEN** el sistema empaqueta los metadatos criptográficos de verificación, el snapshot completo del hogar cifrado con `AES-256-GCM` y los blobs cifrados de los tickets locales disponibles en un fichero `.huchbackup` listo para descargar

#### Scenario: Exportación cuando la clave maestra está bloqueada en el dispositivo
- **WHEN** un miembro autenticado intenta exportar una copia de seguridad pero la clave maestra no está presente en la bóveda local
- **THEN** el sistema solicita introducir y verificar la clave maestra del hogar antes de cifrar y generar el fichero `.huchbackup`

### Requirement: Validación y descifrado seguro antes de restaurar una copia local
El sistema SHALL validar el formato del fichero `.huchbackup`, verificar la clave maestra introducida contra el testigo criptográfico del fichero y descifrar completamente el snapshot antes de modificar o borrar cualquier registro local existente.

#### Scenario: Rechazo ante clave maestra incorrecta sin pérdida de datos locales
- **WHEN** el usuario selecciona un fichero `.huchbackup` válido pero introduce una clave maestra incorrecta
- **THEN** el sistema rechaza la restauración con un error claro y deja intactos tanto la base de datos local como los tickets y la sesión previa

#### Scenario: Rechazo ante fichero corrupto o con formato no válido
- **WHEN** el usuario selecciona un fichero que no cumple el formato `.huchbackup` o cuyo contenido cifrado está dañado
- **THEN** el sistema aborta la restauración con un mensaje descriptivo sin alterar el estado local

### Requirement: Restauración atómica del hogar desde fichero en cualquier momento
El sistema SHALL permitir restaurar un fichero `.huchbackup` desde la pestaña `Hogar` incluso cuando ya existe un hogar configurado, exigiendo confirmación explícita de que los datos locales actuales serán reemplazados y ofreciendo descargar una copia previa del hogar actual antes de ejecutar la sustitución atómica.

#### Scenario: Restauración desde Hogar reemplazando el hogar actual
- **WHEN** un usuario autenticado selecciona un fichero `.huchbackup` desde `Hogar`, confirma el aviso de sustitución e introduce la clave maestra correcta de la copia
- **THEN** el sistema reemplaza de forma atómica todas las tablas del hogar en SQLite, restaura los blobs cifrados de tickets incluidos en la copia, guarda la clave maestra restaurada en la bóveda local, desconecta cualquier sesión previa de Google Drive y lleva a la pantalla de acceso por PIN del hogar restaurado

#### Scenario: Respaldo previo antes de restaurar sobre un hogar con datos
- **WHEN** el usuario abre el diálogo de restauración desde un hogar con datos y elige descargar una copia previa antes de confirmar
- **THEN** el sistema genera y descarga el fichero `.huchbackup` del hogar actual manteniendo abierto el flujo de restauración para que el usuario decida si continúa o cancela

### Requirement: Importación de copia de seguridad al iniciar la aplicación sin hogar
Cuando no existe un hogar configurado localmente, el sistema SHALL ofrecer la opción de importar una copia de seguridad local seleccionando un fichero `.huchbackup` e introduciendo su clave maestra para reconstruir el hogar y pasar directamente al acceso por PIN.

#### Scenario: Importación inicial exitosa desde fichero local
- **WHEN** un dispositivo sin hogar configurado selecciona importar una copia de seguridad, elige un fichero `.huchbackup` válido e introduce su clave maestra correcta
- **THEN** el sistema reconstruye las entidades del hogar en SQLite y los blobs de tickets embebidos, guarda la clave derivada en la bóveda local y muestra inmediatamente la pantalla de inicio de sesión por PIN de los miembros activos
