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

  it('precachea activos estáticos incluyendo wasm para futuros slices offline', () => {
    const patterns = pwaOptions.workbox?.globPatterns ?? [];
    expect(patterns.some((pattern) => pattern.includes('js') && pattern.includes('html'))).toBe(true);
    expect(patterns.some((pattern) => pattern.includes('wasm'))).toBe(true);
  });

  it('incluye configuración base de Cloudflare Pages sin COEP prematuro', () => {
    const headersPath = resolve(projectRoot, 'public/_headers');
    const redirectsPath = resolve(projectRoot, 'public/_redirects');

    expect(existsSync(headersPath)).toBe(true);
    expect(existsSync(redirectsPath)).toBe(true);

    const headersContent = readFileSync(headersPath, 'utf-8');
    expect(headersContent).not.toMatch(/Cross-Origin-Embedder-Policy/i);

    const redirectsContent = readFileSync(redirectsPath, 'utf-8');
    expect(redirectsContent).toContain('/index.html 200');
  });
});
