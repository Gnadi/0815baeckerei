import { defineConfig } from 'vitest/config'
import { loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { antwort, umgebungAus } from './api/manifest'

// index.html liest die Hauptdomain über %VITE_HAUPTDOMAIN%; ohne Wert bliebe der Platzhalter stehen.
process.env.VITE_HAUPTDOMAIN ||= 'semmelpost.at'

/**
 * /api/manifest wie auf Vercel (api/manifest.ts), damit `npm run dev:local` und `vite preview`
 * das Manifest der Bäckerei aus dem Emulator ausliefern.
 */
function manifestApi(mode: string): Plugin {
  const umgebung = umgebungAus({ ...process.env, ...loadEnv(mode, process.cwd(), 'VITE_') })
  const mitte = async (anfrage: IncomingMessage, antwortAn: ServerResponse, weiter: () => void) => {
    if (!anfrage.url?.startsWith('/api/manifest')) return weiter()
    const host = anfrage.headers.host ?? 'localhost'
    const r = await antwort(new URL(anfrage.url, `http://${host}`), host, umgebung)
    antwortAn.statusCode = r.status
    r.headers.forEach((wert, name) => antwortAn.setHeader(name, wert))
    antwortAn.end(await r.text())
  }
  return {
    name: 'semmelpost-manifest',
    configureServer: (server) => { server.middlewares.use(mitte) },
    configurePreviewServer: (server) => { server.middlewares.use(mitte) },
  }
}

export default defineConfig(({ isSsrBuild, mode }) => ({
  // Absolut, nicht './': die Seiten einer Bäckerei liegen auch unter /b/<slug>/verwaltung.
  base: '/',
  plugins: [
    react(),
    manifestApi(mode),
    !isSsrBuild && VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['robots.txt'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Der HEIC-Decoder (gut 3 MB) kommt nur, wenn jemand ein iPhone-Foto hochlädt – nicht in den Offline-Speicher.
        globIgnores: ['**/screenshots/**', '**/heic-to-*.js'],
        navigateFallback: '/index.html',
      },
      // Das Manifest der Plattform. Die Seiten einer Bäckerei verweisen auf /api/manifest
      // (Name und App-Symbol der Bäckerei, siehe BaeckereiApp.tsx).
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
