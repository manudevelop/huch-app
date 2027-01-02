# Spec Delta

## MODIFIED Requirements

### Requirement: Flujo OAuth PKCE en el cliente y gestión segura de sesión Drive local
El cliente PWA SHALL iniciar la autorización OAuth 2.0 con desafío PKCE `S256` y `state` anti-CSRF persistido en almacenamiento compartido del origen con caducidad de 15 minutos, liberar SQLite antes de redirigir, validar `state` y vigencia en el callback, limpiar la URL, guardar la sesión Drive localmente y renovar automáticamente el `access_token` cuando expire.

#### Scenario: Validación de callback OAuth y limpieza de URL
- **WHEN** el navegador vuelve de Google con `?code=...&state=...` coincidente con el estado pendiente vigente en el origen
- **THEN** el cliente intercambia el código mediante `/api/auth/google/exchange`, guarda los tokens localmente y elimina los parámetros OAuth de la barra de direcciones

#### Scenario: Rechazo de callback con state inválido o manipulado
- **WHEN** el parámetro `state` del callback no coincide con el generado localmente
- **THEN** el cliente aborta el intercambio con un error de seguridad y no guarda ningún token

#### Scenario: Rechazo de callback con estado pendiente caducado
- **WHEN** el navegador vuelve de Google cuando el estado pendiente almacenado ha superado los 15 minutos de vigencia
- **THEN** el cliente aborta el intercambio con un error de seguridad, limpia el estado pendiente y no guarda ningún token ni altera la base de datos local

#### Scenario: Retorno de callback OAuth en otra pestaña o navegador desde PWA
- **WHEN** el flujo OAuth se inicia en la PWA instalada y el callback regresa en otra pestaña del mismo origen dentro de los 15 minutos de vigencia
- **THEN** el cliente recupera el estado pendiente (`state` y `codeVerifier`) desde el almacenamiento compartido del origen y completa el intercambio sin error de `state`

## ADDED Requirements

### Requirement: Aviso preventivo y opción de copia de seguridad antes de conectar Google Drive
Cuando el usuario pulsa `Conectar Google Drive` desde un hogar ya configurado en `Hogar`, la aplicación SHALL mostrar un aviso preventivo con opción directa para descargar una copia de seguridad local antes de redirigir a Google; en modo persistente permitirá silenciar este aviso en el dispositivo, mientras que en modo sin persistencia (`:memory:`) el aviso será siempre obligatorio.

#### Scenario: Aviso preventivo con opción de descarga y silenciado en modo persistente
- **WHEN** un usuario en un hogar persistente pulsa `Conectar Google Drive` y no ha silenciado el aviso preventivo
- **THEN** la aplicación muestra un diálogo con botón directo para descargar una copia de seguridad `.huchbackup`, casilla `No volver a mostrar este aviso preventivo` y acción para continuar hacia Google Drive cerrando antes SQLite

#### Scenario: Conexión directa cuando el aviso preventivo fue silenciado en modo persistente
- **WHEN** un usuario en un hogar persistente ya marcó `No volver a mostrar este aviso preventivo` y pulsa `Conectar Google Drive`
- **THEN** la aplicación omite el diálogo preventivo, cierra ordenadamente SQLite e inicia directamente la redirección OAuth hacia Google

#### Scenario: Aviso obligatorio no silenciable en modo sin persistencia
- **WHEN** el dispositivo opera en modo sin persistencia en disco (`:memory:`) y el usuario pulsa `Conectar Google Drive`, incluso si antes silenció el aviso preventivo
- **THEN** la aplicación muestra siempre una alerta destacada advirtiendo que los datos actuales en memoria se perderán al salir hacia Google y ofrece descargar una copia de seguridad antes de continuar
