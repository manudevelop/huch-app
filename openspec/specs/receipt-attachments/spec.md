# receipt-attachments Specification

## Purpose

Permite adjuntar, comprimir en cliente, cifrar localmente con la clave maestra del hogar, consultar bajo demanda, reemplazar y eliminar lógicamente una foto de ticket de compra asociada a cada movimiento, manteniendo los datos binarios separados de SQLite y preservando estrictamente la privacidad de las cuentas personales.

## Requirements

### Requirement: Validación y compresión en cliente de imágenes de tickets
El sistema SHALL aceptar únicamente archivos de imagen (`image/*`) cuyo tamaño de entrada no supere `15 MB`, y MUST redimensionar y comprimir la imagen en el dispositivo antes de cifrarla y almacenarla, limitando su lado mayor a `1600 px` y buscando un tamaño compacto en formato `image/webp` (con respaldo automático a `image/jpeg`) por debajo de `512 KB`.

#### Scenario: Compresión exitosa de una fotografía de ticket grande
- **WHEN** un usuario adjunta una fotografía válida (`image/jpeg` o `image/png`) con resolución superior a `1600 px`
- **THEN** el sistema reduce proporcionalmente sus dimensiones a un máximo de `1600 px` en el lado mayor, la comprime en cliente y genera una imagen lista para cifrado con metadatos exactos de tipo MIME, tamaño en bytes y dimensiones resultantes

#### Scenario: Rechazo de archivo no imagen o excesivamente grande
- **WHEN** un usuario intenta adjuntar un archivo que no es imagen (por ejemplo `application/pdf` o `text/plain`) o una imagen que supera `15 MB`
- **THEN** el sistema rechaza el archivo con un mensaje de error claro y no crea metadatos ni almacena ningún dato binario

### Requirement: Cifrado local con clave maestra del hogar y bóveda de clave no exportable
El sistema SHALL cifrar cada ticket comprimido en el propio dispositivo mediante `AES-256-GCM` usando la clave simétrica derivada de la clave maestra del hogar, un vector de inicialización aleatorio distinto por archivo y datos autenticados asociados (AAD) vinculados al identificador del ticket, y MUST mantener disponible la clave derivada localmente sin almacenar nunca la frase maestra en texto plano.

#### Scenario: Cifrado y descifrado íntegro de un ticket con la clave maestra del hogar
- **WHEN** se adjunta un ticket estando desbloqueada la clave maestra del hogar y posteriormente un miembro autorizado solicita visualizarlo
- **THEN** los bytes almacenados localmente son texto cifrado autenticado (distinto de los bytes de la imagen), y al visualizarlo se descifran recuperando exactamente la imagen comprimida original

#### Scenario: Detección de manipulación o clave incorrecta al descifrar
- **WHEN** se intenta descifrar un blob cifrado con una clave maestra distinta, con un identificador de ticket diferente o con bytes alterados
- **THEN** el descifrado autenticado falla y el sistema rechaza mostrar datos corruptos

#### Scenario: Desbloqueo único de clave maestra en dispositivos sin clave en bóveda local
- **WHEN** un dispositivo ya tiene un hogar configurado pero aún no dispone de la clave derivada en su bóveda local e intenta adjuntar o ver un ticket
- **THEN** el sistema solicita la frase maestra del hogar, verifica criptográficamente que coincide con el testigo del hogar y, si es válida, guarda la clave derivada no exportable para futuras operaciones sin volver a pedir la frase

### Requirement: Adjunto, visualización bajo demanda, reemplazo y eliminación lógica de tickets
El sistema SHALL permitir adjuntar opcionalmente un ticket al crear un movimiento o sobre un movimiento existente desde cámara (en Android) o selector de archivos/galería (en Android y Windows), mostrar un indicador visual en los movimientos con ticket, abrir una vista previa descifrada bajo demanda y permitir reemplazar o eliminar lógicamente el ticket manteniendo como máximo un ticket activo por movimiento.

#### Scenario: Adjunto de ticket al crear o editar un movimiento y visualización bajo demanda
- **WHEN** un miembro autenticado registra un gasto con un ticket adjunto (o lo añade después) y pulsa para ver el ticket en el historial
- **THEN** el movimiento muestra el indicador de ticket adjunto, el sistema descifra la imagen bajo demanda para mostrarla en el visor y libera los recursos temporales al cerrarlo

#### Scenario: Reemplazo de ticket existente generando un nuevo identificador
- **WHEN** un miembro autorizado reemplaza el ticket de un movimiento que ya tenía uno activo
- **THEN** el sistema marca como eliminado lógicamente (`is_deleted = 1`) el ticket anterior, elimina su blob cifrado local y registra el nuevo ticket activo con un nuevo UUID y su nuevo blob cifrado

#### Scenario: Eliminación lógica de ticket sin alterar el movimiento
- **WHEN** un miembro autorizado elimina el ticket de un movimiento
- **THEN** el registro del ticket pasa a `is_deleted = 1` con `revision` incrementada, su blob cifrado local se elimina y el movimiento permanece intacto sin indicador de ticket

### Requirement: Almacenamiento desacoplado de blobs cifrados y baja en cascada
El sistema SHALL persistir los metadatos del ticket en SQLite (`receipts`) con estado de sincronización local (`local_only` por defecto) y los bytes cifrados en un almacén binario local separado de SQLite, y MUST marcar el ticket activo como eliminado lógicamente si se elimina lógicamente el movimiento al que pertenece.

#### Scenario: Separación entre metadatos SQLite y blob binario cifrado
- **WHEN** se adjunta un ticket a un movimiento
- **THEN** SQLite almacena únicamente los metadatos del ticket (`id`, `transaction_id`, `mime_type`, `byte_size`, `encrypted_byte_size`, `width`, `height`, `sha256`, `local_status = 'local_only'`, `revision`, `is_deleted`) y el contenido binario cifrado reside en el almacén de blobs indexado por `id`

#### Scenario: Baja lógica en cascada al eliminar el movimiento padre
- **WHEN** un miembro elimina lógicamente un movimiento que tiene un ticket activo
- **THEN** el ticket asociado también queda marcado con `is_deleted = 1` y su blob cifrado local se limpia

### Requirement: Privacidad estricta de tickets en cuentas personales y transferencias mixtas
El sistema SHALL impedir que un miembro descubra, visualice, adjunte, reemplace o elimine tickets pertenecientes a movimientos de cuentas personales de otros convivientes, y en transferencias entre una cuenta personal ajena y una cuenta compartida SHALL permitir únicamente la visualización si la transferencia le es visible, bloqueando cualquier modificación o eliminación del ticket.

#### Scenario: Bloqueo total sobre tickets de cuentas personales ajenas
- **WHEN** el usuario A adjunta un ticket a un gasto en su cuenta personal `"Mi Ahorro"` y el usuario B intenta consultar, ver, reemplazar o eliminar ese ticket
- **THEN** el sistema rechaza la operación con un error genérico de acceso sin revelar si el ticket o el movimiento existen

#### Scenario: Solo lectura en ticket de transferencia mixta para el conviviente ajeno
- **WHEN** el usuario A adjunta un ticket a una transferencia desde su cuenta personal `"Mi Ahorro"` hacia la cuenta compartida `"Cuenta Casa"`
- **THEN** el usuario B puede ver la transferencia en `"Cuenta Casa"` y visualizar su ticket bajo demanda, pero el sistema bloquea cualquier intento de B por reemplazar o eliminar ese ticket
