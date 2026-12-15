import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Для GitHub Pages проект живёт в подпапке: VITE_BASE=/vecher/ npm run build
  base: process.env.VITE_BASE ?? '/',
  define: {
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest,json}'],
        // Расширенный каталог весит больше стандартного лимита Workbox в 2 МБ.
        maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        runtimeCaching: [
          {
            urlPattern:
              /^https:\/\/(images\.metahub\.space|live\.metahub\.space|is\d+-ssl\.mzstatic\.com|shared\.(?:fastly|akamai)\.steamstatic\.com|cdn-images\.dzcdn\.net)\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'vecher-posters',
              expiration: { maxEntries: 900, maxAgeSeconds: 60 * 60 * 24 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    allowedHosts: true,
  },
  preview: {
    host: true,
    port: 4173,
    strictPort: true,
    allowedHosts: true,
  },
});
