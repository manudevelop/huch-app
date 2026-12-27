# google-drive-sync Specification

## Purpose

Conecta el motor de sincronización cifrada de HuchApp con Google Drive mediante autenticación OAuth 2.0 + PKCE asistida por Cloudflare Pages Functions sin estado, permitiendo operar sobre una carpeta compartida del hogar, incorporar segundos dispositivos desde Drive y sincronizar manual o automáticamente al recuperar conexión.

## Requirements

### Requirement: Intercambio y renovación OAuth sin estado en Cloudflare Pages Functions
El sistema SHALL exponer dos endpoints sin estado (`/api/auth/google/exchange` y `/api/auth/google/refresh`) que intercambien códigos OAuth 2.0 + PKCE y renueven `access_token` contra Google usando el secreto de cliente configurado en variables de entorno del servidor, sin almacenar estado ni recibir nunca la clave maestra ni datos financieros del hogar.

#### Scenario: Intercambio exitoso de código OAuth con PKCE
- **WHEN** el cliente envía una petición `POST` válida a `/api/auth/google/exchange` con `code`, `codeVerifier` y `redirectUri`
- **THEN** la función valida los parámetros, solicita los tokens a Google incluyendo `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` y devuelve `accessToken`, `refreshToken` y `expiresIn` con estado `200`

#### Scenario: Renovación de access token expirado
- **WHEN** el cliente envía una petición `POST` a `/api/auth/google/refresh` con un `refreshToken` válido
- **THEN** la función solicita un nuevo token a Google y devuelve el nuevo `accessToken` y `expiresIn` sin requerir intervención del usuario

#### Scenario: Rechazo de peticiones inválidas o configuración incompleta
- **WHEN** faltan parámetros obligatorios o faltan las variables de entorno `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`
- **THEN** la función devuelve un error JSON claro con código HTTP `400` o `500` sin filtrar secretos

### Requirement: Flujo OAuth PKCE en el cliente y gestión segura de sesión Drive local
El cliente PWA SHALL iniciar la autorización OAuth 2.0 con desafío PKCE `S256` y parámetro anti-CSRF `state`, validar el `state` al recibir el callback de redirección, limpiar los parámetros OAuth de la URL, persistir la conexión Drive de forma local y renovar automáticamente el `access_token` cuando expire.

#### Scenario: Validación de callback OAuth y limpieza de URL
- **WHEN** el navegador vuelve de Google con `?code=...&state=...` coincidente con el `state` almacenado en sesión
- **THEN** el cliente intercambia el código mediante `/api/auth/google/exchange`, guarda los tokens localmente y elimina los parámetros OAuth de la barra de direcciones

#### Scenario: Rechazo de callback con state inválido o manipulado
- **WHEN** el parámetro `state` del callback no coincide con el generado localmente
- **THEN** el cliente aborta el intercambio con un error de seguridad y no guarda ningún token

### Requirement: Adaptador de almacenamiento sobre carpeta compartida de Google Drive
El sistema SHALL implementar las operaciones `list`, `get`, `put` y `delete` contra Google Drive v3 dentro de la carpeta raíz del hogar, organizando los archivos en `manifest.json` y subcarpetas `changes/`, `snapshots/` y `receipts/`, reintentando una vez tras renovar el token si Drive responde `401`, y permitiendo tanto crear una nueva carpeta del hogar como vincular una existente pegando su ID o enlace de Drive.

#### Scenario: Creación de subcarpetas, escritura, listado y lectura en Drive
- **WHEN** el motor de sincronización escribe `manifest.json`, archivos bajo `changes/`, `snapshots/` y `receipts/` mediante el adaptador de Drive y los lista o lee posteriormente
- **THEN** el adaptador crea las subcarpetas si no existen, sube o actualiza los archivos binarios/JSON en la carpeta del hogar, devuelve las rutas relativas ordenadas y recupera exactamente los bytes almacenados

#### Scenario: Reintento automático ante token caducado (HTTP 401)
- **WHEN** una operación contra Google Drive recibe `401 Unauthorized`
- **THEN** el adaptador fuerza la renovación del `access_token` una vez y reintenta la operación de forma transparente

#### Scenario: Extracción flexible del identificador desde enlace o ID de carpeta
- **WHEN** un conviviente pega una URL completa de carpeta compartida de Google Drive o un ID directo de carpeta
- **THEN** el sistema extrae el identificador limpio de la carpeta y vincula el almacenamiento a esa carpeta compartida

### Requirement: Incorporación de un segundo dispositivo desde Google Drive
En la pantalla inicial sin hogar configurado, la aplicación SHALL permitir elegir entre crear un hogar nuevo o unirse a un hogar existente en Google Drive conectando la cuenta de Google, indicando la carpeta compartida del hogar e introduciendo la clave maestra para hidratar SQLite local y pasar directamente al acceso por PIN.

#### Scenario: Unión exitosa de un segundo dispositivo con clave maestra válida
- **WHEN** un dispositivo nuevo selecciona unirse a un hogar existente, conecta Google Drive, introduce el enlace o ID de carpeta compartida y la clave maestra correcta
- **THEN** la aplicación hidrata el hogar local desde el snapshot y deltas cifrados remotos, guarda la clave derivada en la bóveda local y muestra inmediatamente la pantalla de selección de miembro por PIN

#### Scenario: Error controlado con clave maestra incorrecta durante el alta de segundo dispositivo
- **WHEN** el dispositivo nuevo introduce una clave maestra que no coincide con el manifiesto remoto de la carpeta
- **THEN** la aplicación muestra un mensaje de error claro y mantiene el dispositivo sin hogar configurado

### Requirement: Gestión de sincronización con Google Drive y autosincronización en Hogar
En la pestaña `Hogar`, la aplicación SHALL ofrecer una tarjeta dedicada para conectar o desconectar Google Drive sin borrar datos locales, crear o vincular la carpeta compartida del hogar, ejecutar sincronización manual (`Sincronizar ahora`), mostrar el estado y fecha de última sincronización, y activar la sincronización automática al recuperar conectividad de red (`online`).

#### Scenario: Sincronización manual y actualización inmediata de la vista
- **WHEN** un usuario autenticado con Google Drive conectado pulsa `Sincronizar ahora` en la pestaña `Hogar`
- **THEN** la aplicación ejecuta la sincronización cifrada contra Drive, muestra el resumen o estado actualizado y refresca cuentas, movimientos, pendientes, presupuestos y conflictos visibles

#### Scenario: Desconexión de Google Drive preservando los datos locales
- **WHEN** el usuario desconecta Google Drive desde la pestaña `Hogar`
- **THEN** se eliminan las credenciales y configuración local de Drive, pero la base de datos SQLite local y la sesión del hogar permanecen intactas para seguir operando offline

#### Scenario: Sincronización automática al recuperar conectividad
- **WHEN** el dispositivo tiene Google Drive conectado con autosincronización activa y clave maestra desbloqueada y pasa de estado sin conexión a `online`
- **THEN** la aplicación dispara una sincronización automática en segundo plano y refresca la vista si llegaron cambios o conflictos
