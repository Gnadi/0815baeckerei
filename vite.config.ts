import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// index.html liest die Hauptdomain über %VITE_HAUPTDOMAIN%; ohne Wert bliebe der Platzhalter stehen.
process.env.VITE_HAUPTDOMAIN ||= 'semmelpost.at'

export default defineConfig(({ isSsrBuild }) => ({
  // Absolut, nicht './': die Seiten einer Bäckerei liegen auch unter /b/<slug>/verwaltung.
  base: '/',
  plugins: [
    react(),
    !isSsrBuild && VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['robots.txt'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        globIgnores: ['**/screenshots/**'],
        navigateFallback: '/index.html',
      },
      // Ein Manifest für alle: die Bäckerei-Adressen bekommen ab Phase 2 ein eigenes mit Name und Logo.
      manifest: {
        id: '/',
        name: 'Semmelpost · Frühstück an die Haustür',
        short_name: 'Semmelpost',
        description: 'Frühstück vom Bäcker bis zum Vorabend bestellen – morgens hängt das Sackerl an deiner Tür.',
        lang: 'de-AT',
        dir: 'ltr',
        categories: ['food', 'shopping'],
        theme_color: '#e7dfcf',
        background_color: '#e7dfcf',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/semmelpost-icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/semmelpost-icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/semmelpost-icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: '/semmelpost-icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
        screenshots: [
          { src: '/screenshots/handy.jpg', sizes: '780x1688', type: 'image/jpeg', form_factor: 'narrow', label: 'Der Frühstückszettel am Handy' },
          { src: '/screenshots/desktop.jpg', sizes: '1280x800', type: 'image/jpeg', form_factor: 'wide', label: 'Der Frühstückszettel am Computer' },
        ],
      },
    }),
  ],
  test: { environment: 'node', exclude: ['**/node_modules/**', 'tests/emulator/**'] },
}))
