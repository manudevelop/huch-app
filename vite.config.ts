import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import { createPwaOptions, normalizeBasePath } from './src/app/pwaConfig.ts';
import { renderChangelogHtml } from './src/shared/changelog/changelogHtml.ts';

const basePath = normalizeBasePath(process.env.VITE_BASE_PATH);
const projectRoot = import.meta.dirname;
const changelogPath = resolve(projectRoot, 'CHANGELOG.md');
const packageJson = JSON.parse(
  readFileSync(resolve(projectRoot, 'package.json'), 'utf-8'),
) as { version?: string };
const appVersion = packageJson.version ?? '0.0.0';

function changelogStaticPagePlugin(normalizedBase: string): Plugin {
  const routeWithoutSlash = `${normalizedBase}changelog`;
  const routeWithSlash = `${normalizedBase}changelog/`;

  return {
    name: 'huchapp-changelog-static-page',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = req.url?.split('?')[0];
        if (pathname === routeWithoutSlash) {
          res.statusCode = 302;
          res.setHeader('Location', routeWithSlash);
          res.end();
          return;
        }
        if (
          pathname === routeWithSlash ||
          pathname === `${routeWithSlash}index.html`
        ) {
          const markdown = readFileSync(changelogPath, 'utf-8');
          const html = renderChangelogHtml(markdown);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end(html);
          return;
        }
        next();
      });
    },
    generateBundle() {
      const markdown = readFileSync(changelogPath, 'utf-8');
      const html = renderChangelogHtml(markdown);
      this.emitFile({
        type: 'asset',
        fileName: 'changelog/index.html',
        source: html,
      });
    },
  };
}

export default defineConfig({
  base: basePath,
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  plugins: [
    react(),
    tailwindcss(),
    changelogStaticPagePlugin(basePath),
    VitePWA(createPwaOptions(basePath)),
  ],
  optimizeDeps: {
    exclude: ['@sqlite.org/sqlite-wasm'],
  },
  worker: {
    format: 'es',
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: true,
  },
});
