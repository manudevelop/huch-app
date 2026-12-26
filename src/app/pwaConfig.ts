import type { VitePWAOptions } from 'vite-plugin-pwa';

export const pwaOptions: Partial<VitePWAOptions> = {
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
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait-primary',
    theme_color: '#0f766e',
    background_color: '#f8fafc',
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any maskable',
      },
    ],
  },
  workbox: {
    globPatterns: ['**/*.{js,css,html,ico,png,svg,wasm}'],
    navigateFallback: '/index.html',
  },
};
