# HuchApp

Aplicación web progresiva (**PWA**) **offline-first** para llevar la economía doméstica de forma sencilla entre los miembros de un hogar, orientada a **Android** y **Windows** y pensada para alojarse en **Cloudflare Pages** sin servidores de base de datos propios.

## Arquitectura y principios

- **Local-first sobre SQLite WASM**: Los datos residen localmente en el navegador con `@sqlite.org/sqlite-wasm` sobre **OPFS (`opfs-sahpool`)** en un Web Worker dedicado (sin requerir cabeceras COOP/COEP) y migraciones versionadas idempotentes.
- **Privacidad (hogar de confianza)**:
  - Toda la información que salga a la nube (Google Drive en el Slice 5) se cifra de extremo a extremo en el cliente mediante **Web Crypto API** (`PBKDF2-HMAC-SHA256` + `AES-256-GCM`) con la clave maestra del hogar.
  - Cada conviviente accede mediante **perfil + PIN numérico (4–6 dígitos)** almacenado como hash `PBKDF2` con sal única; las cuentas personales son completamente invisibles e inaccesibles para el resto de miembros en la app.
- **Exactitud monetaria**: Todos los importes se almacenan como enteros en céntimos (`*_cents`).
- **Desarrollo por vertical slices con OpenSpec y TDD**: Cada bloque funcional se especifica en `openspec/`, se implementa con TDD estricto y se integra en `develop` mediante Pull Request validada por GitHub Actions CI.

## Stack técnico

- **Frontend / PWA**: Vite 8, React 19, TypeScript (`strict`), Tailwind CSS 4, `vite-plugin-pwa` (Workbox `generateSW`, `autoUpdate`).
- **Persistencia local**: `@sqlite.org/sqlite-wasm` (`opfs-sahpool` en navegador; SQLite real en memoria en pruebas).
- **Criptografía**: Web Crypto API nativa (`crypto.subtle`).
- **Testing (TDD)**: Vitest 5, Testing Library, `jsdom`.
- **Despliegue / CI**: Cloudflare Pages (`public/_headers`, `public/_redirects`) + GitHub Actions (`.github/workflows/ci.yml` en Node 24).

## Requisitos

- Node.js `>= 24.0.0` y `npm`.

## Comandos principales

```bash
# Instalar dependencias
npm install

# Desarrollo local (http://localhost:5173)
npm run dev

# TDD en modo observación
npm run test:watch

# Suite completa de tests (CI)
npm test

# Comprobación de tipos TypeScript
npm run typecheck

# Compilación de producción PWA (dist/)
npm run build

# Previsualización local con Service Worker y modo offline real (http://localhost:4173)
npm run preview
```

> **Nota sobre OPFS y Service Worker**: Los navegadores habilitan OPFS y Service Worker únicamente en contextos seguros (`https://` o `http://localhost`). Si abres la app en un entorno sin OPFS, HuchApp cae de forma controlada a SQLite en memoria y muestra un aviso en pantalla.

## Hoja de ruta por vertical slices

| Slice | Cambio OpenSpec | Estado | Resumen |
| :---: | --- | :---: | --- |
| 0 | `ci-pwa-skeleton` | Completado | PWA offline-first, Vitest (TDD), Cloudflare Pages y GitHub Actions CI en PRs |
| 1 | `household-pin-auth` | Completado | SQLite WASM (OPFS), migraciones, alta del hogar (moneda/clave maestra) y acceso/gestión por PIN |
| 2 | `accounts-and-categories` | Completado | Cuentas compartidas y personales ocultas a terceros + árbol compartido de categorías de 2 niveles |
| 3 | `transactions-and-transfers` | Completado | Registro de gastos, ingresos y transferencias entre cuentas, doble fecha, autoría y saldos |
| 4 | `receipt-attachments` | Completado | Fotos de tickets (cámara/archivo), compresión en cliente y cifrado local |
| 5 | `scheduled-and-pending` | Completado | Planificados (rangos, días hábiles, periodos), zona de Pendientes y GUID determinista `UUIDv5` |
| 6 | `budgets-tracking` | Completado | Presupuestos multicuentas/multicategorías (herencia padre -> subcategorías) y seguimiento |
| UI | `creation-modals-ui` | Completado | Creación de registros en diálogo modal accesible con botón contextual y FAB móvil en las 6 pestañas |
| 7a | `sync-engine-conflicts` | Completado | `StorageProvider`, deltas/snapshots cifrados E2E, tickets diferidos, detección/resolución de conflictos `UUIDv5` y UI de conflictos |
| 7b | `google-drive-oauth` | Pendiente | Adaptador de Google Drive, OAuth en Cloudflare Pages Functions, onboarding de 2.º dispositivo y tarjeta de sincronización |

## Flujo de trabajo (Git Flow + OpenSpec)

- Rama por defecto de integración: `develop` (releases a `main`).
- Ramas funcionales: `feature/<slice>` creadas desde `develop`, asociadas a un Issue y entregadas por PR (`Closes #<n>`).
- Ramas de mantenimiento, archivado o documentación: `chore/<nombre>` entregadas por PR hacia `develop`.
- Especificaciones vivas del sistema: [`openspec/specs/`](./openspec/specs/).
