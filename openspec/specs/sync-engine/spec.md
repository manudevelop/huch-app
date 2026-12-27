# sync-engine Specification

## Purpose

Proporciona un motor de sincronización offline-first cifrado de extremo a extremo e independiente del proveedor de almacenamiento que consolida cambios de múltiples dispositivos mediante deltas inmutables, snapshots periódicos, transferencia diferida de tickets y detección/resolución determinista de conflictos respetando la privacidad de las cuentas personales.

## Requirements

### Requirement: Cifrado de extremo a extremo de deltas, snapshots y manifiesto sin datos sensibles
El sistema SHALL cifrar todos los archivos delta (`changes/*.enc`) y snapshots completos (`snapshots/*.enc`) con la clave maestra del hogar mediante `AES-256-GCM` autenticado y datos asociados (AAD) vinculados a la ruta de cada archivo antes de escribirlos en el proveedor de almacenamiento, y MUST almacenar en `manifest.json` únicamente metadatos técnicos de verificación criptográfica y puntero al último snapshot sin exponer nombres, cuentas, importes ni descripciones en texto plano.

#### Scenario: Ningún dato financiero sale en texto plano al almacenamiento remoto
- **WHEN** un dispositivo sincroniza un hogar con cuentas, movimientos, presupuestos y planificaciones
- **THEN** todos los archivos bajo `changes/` y `snapshots/` contienen exclusivamente texto cifrado autenticado ilegible sin la clave maestra del hogar, y `manifest.json` no contiene nombres de miembros, nombres de cuentas, categorías ni importes

#### Scenario: Rechazo de archivo remoto manipulado o con clave maestra incorrecta
- **WHEN** un dispositivo intenta aplicar un delta o snapshot cuyos bytes fueron alterados o que fue cifrado con una clave maestra diferente
- **THEN** el descifrado autenticado falla y la sincronización se detiene sin modificar la base de datos local

### Requirement: Consolidación transparente de cambios multi-dispositivo mediante deltas inmutables
El sistema SHALL detectar las modificaciones locales realizadas sin conexión en todas las entidades del hogar (hogar, miembros, cuentas, categorías, movimientos, tickets, planificaciones, ocurrencias y presupuestos), publicarlas como archivos delta *append-only* y aplicar de forma idempotente y ordenada por integridad referencial los deltas remotos no aplicados en el resto de dispositivos.

#### Scenario: Convergencia limpia entre dos dispositivos que trabajan sin conexión en entidades distintas
- **WHEN** el dispositivo A registra un gasto y un presupuesto mientras el dispositivo B crea una categoría y otra cuenta sin conexión, y ambos sincronizan posteriormente contra el mismo almacenamiento compartido
- **THEN** ambos dispositivos convergen al mismo estado completo en SQLite con todos los registros, saldos y presupuestos consolidados y sin duplicar operaciones al volver a sincronizar

#### Scenario: Idempotencia ante sincronizaciones repetidas
- **WHEN** un dispositivo ejecuta la sincronización varias veces consecutivas sin nuevos cambios locales ni remotos
- **THEN** no publica archivos delta vacíos ni vuelve a aplicar deltas ya procesados

### Requirement: Snapshots periódicos e hidratación de un segundo dispositivo
El sistema SHALL generar periódicamente un snapshot cifrado completo del estado del hogar y permitir hidratar un dispositivo nuevo a partir de ese snapshot y los deltas posteriores tras verificar la clave maestra del hogar contra el manifiesto remoto.

#### Scenario: Incorporación de un segundo dispositivo con clave maestra válida
- **WHEN** un segundo dispositivo con base de datos vacía se conecta al almacenamiento compartido del hogar e introduce la clave maestra correcta
- **THEN** el sistema verifica la clave contra el manifiesto, descarga y descifra el último snapshot y los deltas posteriores, reconstruye el estado completo del hogar en SQLite local y permite iniciar sesión con el PIN de cualquier conviviente activo

#### Scenario: Rechazo de hidratación con clave maestra incorrecta
- **WHEN** un segundo dispositivo intenta hidratarse con una frase maestra que no coincide con el testigo del manifiesto remoto
- **THEN** el sistema rechaza la clave con un error claro y deja la base de datos local vacía

### Requirement: Sincronización diferida (lazy) de tickets cifrados
El sistema SHALL subir al almacenamiento remoto los blobs cifrados de tickets nuevos (`receipts/<id>.enc`) cambiando su estado local de `local_only` a `synced`, registrar los tickets recibidos desde otros dispositivos en estado `pending_download` sin descargar automáticamente sus imágenes durante la sincronización general, y descargarlos, verificarlos y descifrarlos bajo demanda al abrirlos.

#### Scenario: Subida automática de ticket local y descarga bajo demanda en otro dispositivo
- **WHEN** el dispositivo A adjunta un ticket a un gasto compartido y sincroniza, y el dispositivo B sincroniza y abre posteriormente ese ticket
- **THEN** el dispositivo A sube el blob cifrado marcándolo como `synced`, el dispositivo B recibe los metadatos del ticket como `pending_download` sin descargar la imagen en el sync inicial, y al abrir el ticket B descarga el blob cifrado bajo demanda, lo guarda localmente como `synced` y muestra la imagen descifrada original

### Requirement: Detección determinista de conflictos sin duplicados en ediciones concurrentes y pendientes UUIDv5
El sistema SHALL detectar conflictos cuando dos dispositivos modifiquen de forma concurrente y divergente la misma entidad o resuelvan de forma incompatible una misma ocurrencia planificada con igual identificador determinista `UUIDv5`, preservando ambos estados en `sync_conflicts` sin duplicar movimientos ni sobrescribir datos silenciosamente, y MUST fusionar en silencio cuando ambas versiones coincidan exactamente en sus datos de negocio.

#### Scenario: Conflicto al confirmar offline el mismo pendiente UUIDv5 con importes distintos
- **WHEN** el dispositivo A confirma una ocurrencia planificada con importe `70.00` y el dispositivo B confirma offline esa misma ocurrencia (mismo `UUIDv5`) con importe `64.30`, y ambos sincronizan
- **THEN** el sistema no crea dos movimientos duplicados en `transactions`, registra un conflicto abierto conservando ambas versiones (local y remota) y notifica que requiere resolución manual

#### Scenario: Conflicto entre confirmación y omisión concurrente del mismo pendiente UUIDv5
- **WHEN** el dispositivo A confirma una ocurrencia planificada creando el movimiento y el dispositivo B la omite offline, y ambos sincronizan
- **THEN** el sistema registra un conflicto abierto sobre esa ocurrencia sin perder los datos de la confirmación ni sobrescribir silenciosamente la decisión local

#### Scenario: Fusión silenciosa ante confirmaciones idénticas concurrentes
- **WHEN** dos dispositivos aplican de forma concurrente el mismo estado exacto de negocio sobre una misma entidad sin divergencias
- **THEN** el sistema consolida el registro sin generar ningún conflicto abierto

### Requirement: Resolución manual de conflictos con privacidad estricta de cuentas personales
El sistema SHALL mostrar los conflictos abiertos visibles para el usuario activo comparando la versión local y la versión remota, permitir resolver cada conflicto eligiendo la versión local o la versión remota y propagar la resolución en la siguiente sincronización, ocultando estrictamente los conflictos de cuentas personales ajenas.

#### Scenario: Resolución eligiendo versión local o remota y convergencia final
- **WHEN** un usuario resuelve un conflicto abierto eligiendo la versión local (o la versión remota) y ambos dispositivos sincronizan de nuevo
- **THEN** el conflicto queda marcado como resuelto, la decisión elegida prevalece en el dispositivo local y tras sincronizar ambos dispositivos convergen al mismo registro definitivo sin reabrir el conflicto

#### Scenario: Aislamiento de conflictos pertenecientes a cuentas personales de otro conviviente
- **WHEN** existe un conflicto abierto sobre un movimiento, planificación o presupuesto asociado a una cuenta personal del usuario A y el usuario B consulta los conflictos o intenta resolverlo
- **THEN** el usuario B no ve el conflicto ni su contador, y cualquier intento directo de B por resolver ese conflicto es rechazado con un error genérico de acceso
