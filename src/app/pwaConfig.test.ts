import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createPwaOptions, pwaOptions } from './pwaConfig';

const projectRoot = resolve(__dirname, '../..');

describe('PWA y configuración de Cloudflare Pages', () => {
  it('configura un manifiesto instalable en modo standalone con iconos 192 y 512 existentes', () => {
    expect(pwaOptions.registerType).toBe('autoUpdate');
    expect(pwaOptions.manifest).toBeTruthy();

    const manifest = pwaOptions.manifest;
    if (!manifest || typeof manifest === 'boolean') {
      throw new Error('Se esperaba un objeto manifest configurado');
    }

    expect(manifest.name).toBe('HuchApp — Economía doméstica');
    expect(manifest.short_name).toBe('HuchApp');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(manifest.theme_color).toBe('#0f766e');
    expect(manifest.background_color).toBe('#f8fafc');

    const icons = manifest.icons ?? [];
    const sizes = icons.map((icon) => icon.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');

    for (const icon of icons) {
      const iconPath = resolve(projectRoot, 'public', icon.src.replace(/^\//, ''));
      expect(existsSync(iconPath), `Falta el icono ${icon.src} en public/`).toBe(true);
    }
  });

  it('adapta rutas del manifiesto y fallback cuando se despliega bajo una subruta (GitHub Pages)', () => {
    const pagesOptions = createPwaOptions('huch-app');
    const manifest = pagesOptions.manifest;
    if (!manifest || typeof manifest === 'boolean') {
      throw new Error('Se esperaba un objeto manifest configurado');
    }

    expect(manifest.start_url).toBe('/huch-app/');
    expect(manifest.scope).toBe('/huch-app/');
    expect(manifest.icons?.map((icon) => icon.src)).toEqual([
      '/huch-app/icons/icon-192.png',
      '/huch-app/icons/icon-512.png',
    ]);
    expect(pagesOptions.workbox?.navigateFallback).toBe('/huch-app/index.html');
  });

  it('excluye rutas de API y páginas estáticas (/privacidad, /condiciones, /changelog) de navigateFallbackDenylist en raíz y subruta', () => {
    const rootDenylist = pwaOptions.workbox?.navigateFallbackDenylist ?? [];
    expect(rootDenylist.length).toBeGreaterThanOrEqual(4);

    const matchesAny = (patterns: RegExp[], path: string) =>
      patterns.some((pattern) => pattern.test(path));

    expect(matchesAny(rootDenylist, '/api/auth/google/exchange')).toBe(true);
    expect(matchesAny(rootDenylist, '/privacidad')).toBe(true);
    expect(matchesAny(rootDenylist, '/privacidad/')).toBe(true);
    expect(matchesAny(rootDenylist, '/condiciones')).toBe(true);
    expect(matchesAny(rootDenylist, '/condiciones/')).toBe(true);
    expect(matchesAny(rootDenylist, '/changelog')).toBe(true);
    expect(matchesAny(rootDenylist, '/changelog/')).toBe(true);
    expect(matchesAny(rootDenylist, '/')).toBe(false);
    expect(matchesAny(rootDenylist, '/movimientos')).toBe(false);

    const subOptions = createPwaOptions('/huch-app/');
    const subDenylist = subOptions.workbox?.navigateFallbackDenylist ?? [];
    expect(matchesAny(subDenylist, '/huch-app/api/auth/google/refresh')).toBe(true);
    expect(matchesAny(subDenylist, '/huch-app/privacidad')).toBe(true);
    expect(matchesAny(subDenylist, '/huch-app/privacidad/')).toBe(true);
    expect(matchesAny(subDenylist, '/huch-app/condiciones')).toBe(true);
    expect(matchesAny(subDenylist, '/huch-app/condiciones/')).toBe(true);
    expect(matchesAny(subDenylist, '/huch-app/changelog')).toBe(true);
    expect(matchesAny(subDenylist, '/huch-app/changelog/')).toBe(true);
    expect(matchesAny(subDenylist, '/huch-app/')).toBe(false);
  });

  it('precachea activos estáticos incluyendo wasm para futuros slices offline', () => {
    const patterns = pwaOptions.workbox?.globPatterns ?? [];
    expect(patterns.some((pattern) => pattern.includes('js') && pattern.includes('html'))).toBe(true);
    expect(patterns.some((pattern) => pattern.includes('wasm'))).toBe(true);
  });

  it('incluye configuración base de Cloudflare Workers sin COEP prematuro ni _redirects con bucle', () => {
    const headersPath = resolve(projectRoot, 'public/_headers');
    const redirectsPath = resolve(projectRoot, 'public/_redirects');
    const wranglerPath = resolve(projectRoot, 'wrangler.jsonc');

    expect(existsSync(headersPath)).toBe(true);
    expect(existsSync(redirectsPath)).toBe(false);
    expect(existsSync(wranglerPath)).toBe(true);

    const headersContent = readFileSync(headersPath, 'utf-8');
    expect(headersContent).not.toMatch(/Cross-Origin-Embedder-Policy/i);

    const wranglerConfig = JSON.parse(readFileSync(wranglerPath, 'utf-8')) as {
      name?: string;
      main?: string;
      assets?: {
        directory?: string;
        not_found_handling?: string;
        run_worker_first?: string[];
      };
    };
    expect(wranglerConfig.name).toBe('huch-app');
    expect(wranglerConfig.main).toBe('functions/worker.ts');
    expect(wranglerConfig.assets?.directory).toBe('./dist');
    expect(wranglerConfig.assets?.not_found_handling).toBe('single-page-application');
    expect(wranglerConfig.assets?.run_worker_first).toContain('/api/*');
  });

  it('consolida los tokens de estilo, la guía de diseño y los activos oficiales del icono', () => {
    const cssPath = resolve(projectRoot, 'src/index.css');
    const designSystemPath = resolve(projectRoot, 'docs/design-system.md');
    const faviconPath = resolve(projectRoot, 'public/favicon.svg');
    const icon192Path = resolve(projectRoot, 'public/icons/icon-192.png');
    const icon512Path = resolve(projectRoot, 'public/icons/icon-512.png');

    expect(existsSync(cssPath)).toBe(true);
    expect(existsSync(designSystemPath)).toBe(true);
    expect(existsSync(faviconPath)).toBe(true);

    const cssContent = readFileSync(cssPath, 'utf-8');
    expect(cssContent).toContain('--color-brand-primary: #0f766e');
    expect(cssContent).toContain('--color-brand-accent: #14b8a6');
    expect(cssContent).toContain('--color-brand-coin: #fbbf24');

    const faviconContent = readFileSync(faviconPath, 'utf-8');
    expect(faviconContent).toContain('<svg');
    expect(faviconContent).not.toContain('<image');

    const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(readFileSync(icon192Path).subarray(0, 8).equals(pngSignature)).toBe(true);
    expect(readFileSync(icon512Path).subarray(0, 8).equals(pngSignature)).toBe(true);
  });
});
