# Design: ci-pwa-skeleton

## Context

Ver `proposal.md` (sección *Why*) para la motivación de este Slice 0. El repositorio `manudevelop/huch-app` se encuentra actualmente en la rama `main` sin commits previos y únicamente contiene el directorio `openspec/`. El entorno local dispone de Node.js 24 (`npm` 11) y `gh` CLI.

Este slice establece la estructura mínima sobre la que se construirán los 7 slices funcionales posteriores (`household-pin-auth`, `accounts-and-categories`, `transactions-and-transfers`, `receipt-attachments`, `encrypted-drive-sync`, `scheduled-and-pending`, `budgets-tracking`), siguiendo Git Flow y TDD desde el primer entregable.

## Goals / Non-Goals

**Goals:**
- Establecer un proyecto SPA/PWA estático compilable y desplegable en Cloudflare Pages (`dist/`).
- Configurar un ciclo TDD rápido y determinista (`vitest`) para lógica y componentes React.
- Configurar soporte PWA offline-first instalable en Android y Windows (`manifest.webmanifest` + Service Worker con precaché de activos).
- Configurar GitHub Actions CI que valide automáticamente `typecheck`, `test` y `build` en cada PR dirigida a `develop` y `main`.
- Definir una estructura de carpetas preparada para crecer por slices verticales sin acoplamiento prematuro.

**Non-Goals:**
- No se incorpora todavía SQLite WASM ni persistencia de negocio (se introducirá en el Slice 1).
- No se añaden Cloudflare Pages Functions ni integración OAuth de Google Drive (se introducirá en el Slice 5).
- No se añaden pruebas E2E con navegador headless (Playwright) en este slice para mantener el pipeline inicial ligero; se evaluará en slices posteriores si aporta valor.

## Decisions

### 1. Vite + React + TypeScript + Tailwind CSS como base de la PWA
- **Elección**: SPA estática con Vite, React 19, TypeScript en modo estricto (`strict: true`) y Tailwind CSS.
- **Alternativas consideradas**: Next.js / Remix (descartados por introducir complejidad de SSR innecesaria para una app 100% cliente/offline-first con SQLite local); Svelte/Vue (válidos, pero React ofrece mayor ecosistema de tooling y testing consolidado).
- **Razón**: Encaja directamente con despliegue estático en Cloudflare Pages y con ejecución 100% local en el navegador.

### 2. Gestor de paquetes `npm` con `package-lock.json`
- **Elección**: `npm` (incluido con Node.js LTS/24, usando `npm ci` en CI).
- **Alternativas consideradas**: `pnpm` (no preinstalado en el entorno actual y requiere pasos extra de activación en Windows y CI).
- **Razón**: Cero fricción de configuración local y soporte nativo de caché en `actions/setup-node`.

### 3. PWA offline con `vite-plugin-pwa` (Workbox `generateSW`, `autoUpdate`)
- **Elección**: Generación automática de Service Worker con precaché de activos estáticos (`**/*.{js,css,html,ico,png,svg,wasm}`), `registerType: 'autoUpdate'`, y manifiesto web (`display: 'standalone'`, iconos SVG/PNG 192x192 y 512x512).
- **Alternativas consideradas**: Service Worker manual (más propenso a errores de invalidación de caché y mantenimiento de lista de activos).
- **Razón**: Garantiza apertura offline inmediata y actualización transparente en todos los dispositivos del hogar cuando se despliega una nueva versión en Cloudflare Pages.

### 4. Entorno de TDD con Vitest + Testing Library + jsdom
- **Elección**: `vitest` (compartiendo configuración con Vite), `@testing-library/react`, `@testing-library/jest-dom` y `@testing-library/user-event` sobre `jsdom`.
- **Scripts de contrato**:
  - `npm run dev`: servidor local de desarrollo.
  - `npm run test:watch`: modo interactivo para el ciclo TDD rojo -> verde -> refactor.
  - `npm test`: ejecución única no interactiva (`vitest run`) usada por CI.
  - `npm run typecheck`: `tsc --noEmit`.
  - `npm run build`: generación del bundle de producción + artefactos PWA en `dist/`.
- **Razón**: Arranque sub-segundo y misma resolución de módulos/alias que Vite.

### 5. Despliegue en Cloudflare Pages sin cabeceras COOP/COEP prematuras
- **Elección**: Incluir configuración base para SPA en Cloudflare Pages (`public/_redirects` o manejo nativo de fallback SPA, y `public/_headers` con cabeceras de seguridad básicas sin `COEP: require-corp`).
- **Razón**: En el Slice 1 usaremos SQLite WASM sobre OPFS con VFS `opfs-sahpool` en Web Worker, que **no** requiere `SharedArrayBuffer` ni COOP/COEP, evitando así conflictos futuros con flujos OAuth de Google Drive en el Slice 5.

### 6. Estructura de código y primer comportamiento verificable (TDD)
```
  src/
  |-- app/                  (App shell y composicion raiz)
  |-- shared/
  |     +-- connectivity/   (hook useOnlineStatus + indicador online/offline)
  |-- main.tsx              (punto de entrada + registro SW)
  +-- index.css             (Tailwind CSS)
```
- El estado de conectividad se encapsula en `useOnlineStatus` (escuchando `navigator.onLine` y los eventos `online` / `offline` de `window`) y se muestra en el shell inicial (`App`), permitiendo validar el ciclo TDD completo de forma limpia y realista.

### 7. Workflow de GitHub Actions CI (`.github/workflows/ci.yml`)
- **Disparadores**: `pull_request` hacia `[develop, main]` y `push` a `[develop, main]`.
- **Pasos**: checkout -> setup Node 22/24 con caché `npm` -> `npm ci` -> `npm run typecheck` -> `npm test` -> `npm run build`.
- **Concurrencia**: cancelar ejecuciones previas en la misma rama/PR (`cancel-in-progress: true`) para feedback rápido.

## Risks / Trade-offs

- **[Service Worker activo en pruebas locales]** → En desarrollo (`vite dev`), el SW se mantiene deshabilitado por defecto (`devOptions.enabled: false`) o aislado para no cachear código antiguo mientras se desarrolla; el comportamiento offline completo se verifica sobre `npm run build` + `vite preview`.
- **[Diferencias de versión de Node entre local (24) y CI]** → Fijar `node-version: '22'` o `'24'` explícitamente en `.github/workflows/ci.yml` y documentar `engines` en `package.json` para reproducibilidad (se usará Node 24 para coincidir con el entorno local).
- **[Bootstrap inicial de Git Flow en repo vacío]** → Al no existir commits ni rama `develop`, el primer paso operativo antes de crear la rama `feature/ci-pwa-skeleton` consiste en crear un commit base en `main` con `openspec/` y bifurcar `develop`, subiendo ambas ramas a `origin`.

## Migration Plan

1. **Bootstrap Git Flow (una sola vez)**: crear commit inicial en `main` (rastreando `openspec/`), crear la rama `develop` desde `main` y subir ambas a `origin`.
2. **Flujo del Slice 0**: crear Issue en GitHub para `ci-pwa-skeleton`, abrir rama `feature/ci-pwa-skeleton` desde `develop`, implementar con TDD, abrir PR hacia `develop` vinculada al Issue y verificar que GitHub Actions CI pasa en verde.
3. **Rollback**: al tratarse de un repositorio nuevo sin producción previa, cualquier ajuste se corrige directamente en la rama feature antes del merge a `develop`.
