# Proposal: ci-pwa-skeleton

## Why

Antes de implementar las capacidades de negocio de economía doméstica en bloques incrementales (*vertical slices*), el repositorio necesita una base ejecutable que permita desarrollar con **TDD**, validar automáticamente cada **Pull Request** en Git Flow y entregar una **PWA offline-first** desplegable en Cloudflare Pages para Android y Windows. Establecer este Slice 0 garantiza que, desde el primer bloque funcional (`household-pin-auth`), todas las entregas sean verificables, instalables y protegidas por CI.

## What Changes

- Inicializar el proyecto web con **Vite + React + TypeScript + Tailwind CSS** y configurar **Vitest + Testing Library** como entorno base para desarrollo guiado por pruebas (TDD).
- Configurar capacidades de **PWA offline-first** (`vite-plugin-pwa`, manifiesto web, iconos base y Service Worker con precaché de recursos) para instalación y apertura sin conexión en Android y Windows.
- Implementar una pantalla inicial mínima (*app shell* responsive) que confirme el arranque local y muestre el estado de conectividad (online/offline) como primer comportamiento verificable mediante TDD.
- Añadir la configuración de despliegue estático para **Cloudflare Pages** (incluyendo cabeceras necesarias para futuros workers/OPFS cuando proceda y fallback SPA).
- Añadir un workflow de **GitHub Actions CI** que ejecute automáticamente comprobación de tipos, suite de tests y build de producción al abrir o actualizar Pull Requests hacia `develop` y `main`.

### Fuera de alcance (Out of Scope)

- Base de datos SQLite WASM / OPFS, gestión de hogar, clave maestra y autenticación por PIN (Slice 1: `household-pin-auth`).
- Cuentas compartidas/personales y árbol de categorías de 2 niveles (Slice 2: `accounts-and-categories`).
- Registro de gastos, ingresos, transferencias y saldos (Slice 3: `transactions-and-transfers`).
- Captura y cifrado de fotos de tickets (Slice 4: `receipt-attachments`).
- Sincronización cifrada con Google Drive, `StorageProvider`, OAuth en Cloudflare Functions y resolución de conflictos (Slice 5: `encrypted-drive-sync`).
- Movimientos planificados, zona de Pendientes y GUID determinista (Slice 6: `scheduled-and-pending`).
- Presupuestos multicuentas y multicategorías (Slice 7: `budgets-tracking`).

## Capabilities

### New Capabilities

- `pwa-offline-shell`: Aplicación web progresiva instalable y operativa sin conexión en Android y Windows, con interfaz base responsive e indicador de estado de conectividad.
- `ci-quality-gate`: Verificación automatizada en Pull Requests hacia `develop` y `main` que ejecuta pruebas unitarias/componentes, validación de tipos y compilación de producción.

### Modified Capabilities

*(Ninguna — repositorio inicial sin especificaciones previas).*

## Impact

- **Repositorio y Git Flow**: Requiere commit inicial en `main` con la estructura `openspec/` y creación de la rama `develop` antes de abrir el Issue y la rama `feature/ci-pwa-skeleton` con su PR a `develop`.
- **Código y herramientas**: Introduce `package.json`, configuración de TypeScript, Vite, Tailwind CSS, Vitest, `vite-plugin-pwa`, archivos fuente iniciales en `src/`, configuración de Cloudflare Pages (`public/_headers` / SPA) y workflow `.github/workflows/ci.yml`.
- **Dependencias externas**: Node.js LTS y `pnpm`/`npm` para instalación local y ejecución en runners de GitHub Actions.
