# Proposal: household-pin-auth

## Why

La aplicación ya dispone del shell PWA offline-first y del pipeline CI, pero aún carece de persistencia local real y de identidad de usuarios del hogar. Sin SQLite local, configuración del hogar (moneda y clave maestra verificable) e identificación por PIN, no es posible atribuir movimientos ni aislar cuentas personales en los siguientes bloques funcionales.

## What Changes

- Introducir el motor de **persistencia local SQLite WASM** con soporte de migraciones versionadas y persistencia offline en navegador mediante OPFS (`opfs-sahpool`), con modo en memoria para pruebas automatizadas.
- Implementar el flujo de **configuración inicial del hogar** (*onboarding*): nombre del hogar, moneda única del hogar (por defecto `EUR`), definición de la clave maestra del hogar (almacenando únicamente sal PBKDF2 y testigo cifrado `AES-256-GCM`, nunca la clave en claro) y creación del primer miembro con su PIN.
- Implementar la **gestión de miembros y acceso por PIN**: pantalla de selección de perfil + teclado/entrada de PIN numérico (4–6 dígitos almacenados como hash PBKDF2 con sal), sesión activa en memoria, bloqueo/cambio rápido de usuario desde la cabecera, alta de nuevos convivientes, edición de nombre, cambio de PIN propio, restablecimiento de PIN olvidado (modelo hogar de confianza) y desactivación lógica (preservando autoría histórica).

### Fuera de alcance (Out of Scope)

- Cuentas compartidas y personales y árbol de categorías de 2 niveles (Slice 2: `accounts-and-categories`).
- Registro de gastos, ingresos, transferencias y cálculo de saldos (Slice 3: `transactions-and-transfers`).
- Adjuntos fotográficos de tickets cifrados (Slice 4: `receipt-attachments`).
- Sincronización cifrada con Google Drive, `StorageProvider`, OAuth en Cloudflare Functions y resolución de conflictos (Slice 5: `encrypted-drive-sync`).
- Movimientos planificados, zona de Pendientes y GUID determinista (Slice 6: `scheduled-and-pending`).
- Presupuestos multicuentas y multicategorías (Slice 7: `budgets-tracking`).

## Capabilities

### New Capabilities

- `local-sqlite-storage`: Persistencia offline local en SQLite WASM con ejecutor de migraciones versionadas y almacenamiento duradero en el dispositivo sin requerir cabeceras COOP/COEP.
- `household-setup`: Creación, lectura y verificación de la configuración del hogar, incluyendo moneda única y validación criptográfica de la clave maestra mediante testigo cifrado.
- `member-pin-auth`: Administración del ciclo de vida de convivientes y autenticación local mediante perfil y PIN numérico con cambio rápido de usuario.

### Modified Capabilities

*(Ninguna — `pwa-offline-shell` y `ci-quality-gate` mantienen sus requisitos sin cambios).*

## Impact

- **Dependencias**: Incorpora `@sqlite.org/sqlite-wasm` como dependencia de producción y utiliza la Web Crypto API nativa del navegador / Node 24 (`crypto.subtle`) sin librerías criptográficas externas adicionales.
- **Código fuente**: Añade módulos de infraestructura local (`src/infrastructure/db/`, `src/infrastructure/crypto/`), dominio/repositorios del hogar y miembros (`src/features/household/`, `src/features/auth/`) e integración en el shell `src/app/App.tsx`.
- **Rendimiento y PWA**: El archivo `sqlite3.wasm` quedará incluido en el precaché del Service Worker (`**/*.{...,wasm}` ya configurado en el Slice 0) para garantizar arranque 100% offline.
