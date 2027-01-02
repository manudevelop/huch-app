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

# Validar formato y reglas editoriales de CHANGELOG.md (añade -- --release antes de main)
npm run changelog:check

# Mostrar el bloque de notas de la versión actual (o una versión concreta) desde CHANGELOG.md
npm run changelog:notes

# Consolidar [Unreleased] en la siguiente versión SemVer antes de abrir PR a main
npm run release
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
| 7b | `google-drive-oauth` | Completado | Adaptador de Google Drive, OAuth en Cloudflare Pages Functions, onboarding de 2.º dispositivo y tarjeta de sincronización |
| UI | `sticky-header-and-user-theme` | Completado | Cabecera superior siempre fija, modal de ajustes personales por usuario y modo claro/oscuro/sistema local |
| Legal | `oauth-branding-and-legal-pages` | Completado | Páginas estáticas públicas de Privacidad y Condiciones, exclusiones SW y enlaces legales para Google OAuth |
| Release | `user-changelog-and-versioning` | Completado | `CHANGELOG.md` para usuarios finales, consolidación SemVer (`npm run release`), puerta CI hacia `main`, página `/changelog/` y versión visible en Hogar |
| Release | `auto-release-tag-and-github-release` | Completado | Extractor `npm run changelog:notes`, creación automática e idempotente de tag `vX.Y.Z` + GitHub Release al publicar en `main` y deduplicación de `pages.yml` |

## Flujo de trabajo (Git Flow + OpenSpec)

- Rama por defecto de integración: `develop` (releases a `main`).
- Ramas funcionales: `feature/<slice>` creadas desde `develop`, asociadas a un Issue y entregadas por PR (`Closes #<n>`).
- Ramas de mantenimiento, archivado o documentación: `chore/<nombre>` entregadas por PR hacia `develop`.
- Especificaciones vivas del sistema: [`openspec/specs/`](./openspec/specs/).
- **Historial de cambios y publicación en `main` (`CHANGELOG.md`)**:
  - Cada cambio visible para los usuarios finales integrado en `develop` debe añadir una entrada breve en español cotidiano dentro de `## [Unreleased]` en [`CHANGELOG.md`](./CHANGELOG.md), usando únicamente las secciones `Cambios importantes`, `Novedades`, `Mejoras` o `Correcciones` (sin jerga interna ni enlaces a PRs, issues o commits).
  - Antes de abrir una Pull Request hacia `main`, ejecuta `npm run release` (infiere el salto SemVer según las secciones de `[Unreleased]`, o acepta `npm run release -- patch|minor|major`) para consolidar `[Unreleased]` en `[X.Y.Z] - YYYY-MM-DD` y actualizar `package.json` y `package-lock.json`.
  - CI bloquea cualquier Pull Request hacia `main` si quedan entradas en `[Unreleased]`, si `package.json` no coincide con la última versión de `CHANGELOG.md` o si el archivo contiene referencias internas de desarrollo.
  - Al fusionarse en `main`, el workflow `.github/workflows/release.yml` crea automáticamente (de forma idempotente) el tag `vX.Y.Z` y la GitHub Release usando exclusivamente el bloque de notas de esa versión en `CHANGELOG.md`.

## Configuración de sincronización con Google Drive (Cloudflare Pages)

HuchApp cifra todos los deltas, snapshots y tickets **en el navegador** con la clave maestra del hogar (`AES-256-GCM`) antes de subirlos a Google Drive. Las Cloudflare Pages Functions (`/api/auth/google/exchange` y `/api/auth/google/refresh`) son **100 % sin estado** y solo protegen `GOOGLE_CLIENT_SECRET` durante el intercambio y renovación OAuth 2.0 + PKCE.

### 1. Crear credenciales OAuth e información de marca en Google Cloud Console

1. Crea un proyecto en [Google Cloud Console](https://console.cloud.google.com/) y activa la **Google Drive API**.
2. En **Google Auth Platform → Branding (Información de marca)**, rellena los datos públicos bajo el dominio autorizado `manudev.es`:
   - **Nombre de la aplicación**: `HuchApp`
   - **Correo de asistencia al usuario**: `manolo.developer@gmail.com`
   - **Logotipo de la aplicación**: [`public/icons/icon-192.png`](./public/icons/icon-192.png) (o [`public/icons/icon-512.png`](./public/icons/icon-512.png))
   - **Página principal de la aplicación**: `https://manudev.es/huchapp/` *(asegúrate de incluir en la landing enlaces visibles a la Política de privacidad y a las Condiciones del servicio)*
   - **Vínculo a la política de privacidad**: `https://huchapp.manudev.es/privacidad`
   - **Vínculo a las condiciones del servicio**: `https://huchapp.manudev.es/condiciones`
   - **Dominios autorizados**: `manudev.es` (cubre tanto `manudev.es/huchapp/` como `huchapp.manudev.es`)
3. En **Google Auth Platform → Audience**, elige **External**:
   - Para uso privado familiar sin verificación pública puedes mantenerlo en **Testing** añadiendo los correos como *Test users* (hasta 100 usuarios, los *refresh tokens* caducan a los 7 días).
   - Al publicar en **Production**, ten en cuenta que el alcance actual `https://www.googleapis.com/auth/drive` es un scope **restringido**: publicar la pantalla de marca funciona para evitar la caducidad de 7 días en pruebas, mientras que completar la verificación pública oficial de Google para un scope restringido suele requerir una evaluación de seguridad **CASA**.
4. En **Clients → Create OAuth client ID**, elige **Web application**:
   - **Authorized JavaScript origins**: `https://huchapp.manudev.es` (y `http://localhost:8788` si pruebas con `wrangler dev`).
   - **Authorized redirect URIs**: `https://huchapp.manudev.es/` (con barra final).
5. Anota el **Client ID** y el **Client Secret**.

### 2. Configurar variables de entorno en Cloudflare Pages

En tu proyecto de Cloudflare Pages (**Settings → Environment variables**, en Production y Preview):

| Variable | Tipo | Dónde se usa |
| --- | --- | --- |
| `VITE_GOOGLE_CLIENT_ID` | Texto plano (Build) | Cliente PWA (inicia OAuth PKCE) |
| `GOOGLE_CLIENT_ID` | Texto plano (Runtime) | Pages Functions `/api/auth/google/*` |
| `GOOGLE_CLIENT_SECRET` | **Secret** (Runtime) | Pages Functions `/api/auth/google/*` (nunca se envía al navegador) |

Consulta también [`.env.example`](./.env.example).

### 3. Compartir la carpeta del hogar entre convivientes

1. El primer miembro crea el hogar en HuchApp, entra en la pestaña **Hogar → Sincronización cifrada (Google Drive)**, pulsa **Conectar Google Drive**, crea la carpeta del hogar y pulsa **Sincronizar ahora**.
2. En Google Drive, comparte esa carpeta con permiso de **Editor** con las cuentas de Google del resto de miembros del hogar.
3. Cada nuevo dispositivo abre HuchApp, elige **Unirme desde Google Drive**, conecta su cuenta de Google, pega el enlace o ID de la carpeta compartida e introduce la **clave maestra del hogar**. Tras hidratar la base local, accede con su **PIN** personal.
