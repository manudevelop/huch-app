# Tasks: ci-pwa-skeleton

## 1. Bootstrap de Git Flow e Issue del slice

- [ ] 1.1 Crear `.gitignore` base (Node, `dist`, cachés), realizar el commit inicial en `main` con `openspec/` y `.gitignore`, crear la rama `develop` desde `main` y subir ambas a `origin` (verificar con `git branch -a` y `git ls-remote --heads origin` que existen `main` y `develop`).
- [ ] 1.2 Crear el Issue en GitHub para el Slice 0 (`ci-pwa-skeleton`) y crear la rama `feature/ci-pwa-skeleton` desde `develop` (verificar el número de Issue creado con `gh issue view` y `git branch --show-current` igual a `feature/ci-pwa-skeleton`).

## 2. Esqueleto Vite + React + TypeScript + Tailwind + Vitest (TDD)

- [ ] 2.1 Inicializar `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, estilos Tailwind CSS y configuración de Vitest (`jsdom` + `@testing-library/react` + `@testing-library/jest-dom`) con scripts `dev`, `test`, `test:watch`, `typecheck` y `build` (verificar instalando dependencias con `npm install` y ejecutando `npm run typecheck`).

## 3. Indicador de conectividad y App Shell responsive (TDD)

- [ ] 3.1 **TDD Rojo -> Verde -> Refactor** para `useOnlineStatus`: escribir primero pruebas unitarias en `src/shared/connectivity/useOnlineStatus.test.ts` cubriendo estado inicial online/offline y transiciones ante eventos `offline` y `online`; confirmar que fallan, implementar `src/shared/connectivity/useOnlineStatus.ts` y verificar que `npm test` pasa en verde.
- [ ] 3.2 **TDD Rojo -> Verde -> Refactor** para el shell inicial `App`: escribir primero pruebas de componente en `src/app/App.test.tsx` verificando el título de la app, renderizado del estado online/offline reactivo y estructura accesible *mobile-first*; confirmar que fallan, implementar `src/app/App.tsx` y `src/main.tsx`, y verificar que `npm test` y `npm run typecheck` pasan en verde.

## 4. Capacidades PWA offline-first y preparación Cloudflare Pages

- [ ] 4.1 Configurar `vite-plugin-pwa` (manifiesto `standalone`, nombre, colores, iconos 192x192 y 512x512 en `public/`, registro `autoUpdate` y precaché de activos estáticos), añadir configuración base de Cloudflare Pages (`public/_headers` y `public/_redirects`), y escribir prueba automatizada que valide la configuración del manifiesto/build PWA (verificar ejecutando `npm run build` y comprobando que `dist/manifest.webmanifest` y `dist/sw.js` se generan correctamente).

## 5. Integración continua (GitHub Actions CI) y entrega por PR

- [ ] 5.1 Crear `.github/workflows/ci.yml` disparado en `pull_request` hacia `develop` y `main` (y `push` en ambas) ejecutando `npm ci`, `npm run typecheck`, `npm test` y `npm run build` con Node 24 y cancelación de concurrencia (verificar sintaxis YAML y que los mismos comandos pasan localmente en verde).
- [ ] 5.2 Hacer commit y push de `feature/ci-pwa-skeleton`, abrir la Pull Request hacia `develop` enlazando el Issue del Slice 0 (`Closes #<n>`), y verificar mediante `gh pr checks` que todos los checks de GitHub Actions CI finalizan en verde.

## Workflow follow-up

- Revisar y fusionar la PR en `develop` una vez que los checks de CI estén en verde.
- Archivar el cambio `ci-pwa-skeleton` con `/openspec-archive-change` tras completar la entrega y verificar el estado archivado.
