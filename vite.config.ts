import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      workbox: { globPatterns: ['**/*.{js,css,html,svg,woff2}'], maximumFileSizeToCacheInBytes: 6 * 1024 * 1024 },
      manifest: {
        name: 'Grimtable',
        short_name: 'Grimtable',
        description: 'A dark-fantasy tabletop adventure run by an AI game master.',
        theme_color: '#070B16',
        background_color: '#070B16',
        display: 'standalone',
        orientation: 'portrait',
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
    }),
  ],
  // The built site is committed in docs/ so GitHub Pages can serve main:/docs with no Actions.
  build: { outDir: 'docs', emptyOutDir: true },
  server: { host: true, port: 5173 },
  test: { include: ['tests/**/*.test.ts'] },
});
