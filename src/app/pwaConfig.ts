import type { VitePWAOptions } from 'vite-plugin-pwa';

export function normalizeBasePath(basePath = '/'): string {
  const trimmed = basePath.trim();
  if (!trimmed || trimmed === '/') {
    return '/';
  }
  const withLeadingSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeadingSlash.endsWith('/') ? withLeadingSlash : `${withLeadingSlash}/`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function createPwaOptions(basePath = '/'): Partial<VitePWAOptions> {
  const base = normalizeBasePath(basePath);
  const escapedBase = escapeRegExp(base);

  return {
    registerType: 'autoUpdate',
    includeAssets: ['favicon.svg', 'icons/icon-192.png', 'icons/icon-512.png'],
    devOptions: {
      enabled: false,
    },
    manifest: {
      name: 'HuchApp — Economía doméstica',
      short_name: 'HuchApp',
      description: 'Economía doméstica compartida, privada y offline-first para el hogar.',
      lang: 'es',
      start_url: base,
      scope: base,
      display: 'standalone',
      orientation: 'portrait-primary',
      theme_color: '#0f766e',
      background_color: '#f8fafc',
      icons: [
        {
          src: `${base}icons/icon-192.png`,
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: `${base}icons/icon-512.png`,
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any maskable',
        },
      ],
    },
    workbox: {
      globPatterns: ['**/*.{js,css,html,ico,png,svg,wasm}'],
      navigateFallback: `${base}index.html`,
      navigateFallbackDenylist: [
        new RegExp(`^${escapedBase}api(?:/|$)`),
        new RegExp(`^${escapedBase}privacidad(?:/|$)`),
        new RegExp(`^${escapedBase}condiciones(?:/|$)`),
        new RegExp(`^${escapedBase}changelog(?:/|$)`),
      ],
    },
  };
}

export const pwaOptions: Partial<VitePWAOptions> = createPwaOptions('/');

