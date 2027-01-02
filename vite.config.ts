import { defineConfig } from 'vitest/config'
import { loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { antwort, umgebungAus } from './api/manifest.ts'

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

/**
 * Beim Produktions-Deployment auf Vercel (oder mit SEMMELPOST_PRODUKTION=1) bricht der Build ab, wenn die
 * Firebase-Konfiguration fehlt. Sonst setzt src/config/firebase.ts still die Platzhalter des Emulators ein, und die
 * ausgelieferte Seite spricht mit einem Projekt, das es nicht gibt. Vorschauen, lokale Builds und die CI dürfen mit
 * Platzhaltern bauen: Eine Vorschau ohne Firebase zeigt Startseite und Demo, nur Bestellen und Verwaltung gehen nicht.
 */
function pruefeProduktion(mode: string) {
  if (process.env.VERCEL_ENV !== 'production' && process.env.SEMMELPOST_PRODUKTION !== '1') return
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env }
  const fehlt = ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID', 'VITE_FIREBASE_AUTH_DOMAIN',
    'VITE_FIREBASE_STORAGE_BUCKET']
    .filter((n) => !env[n])
  if (fehlt.length) throw new Error(`Produktions-Build ohne ${fehlt.join(', ')} – in den Umgebungsvariablen von Vercel setzen.`)
  if (env.VITE_USE_EMULATOR === 'true') throw new Error('Produktions-Build mit VITE_USE_EMULATOR=true')
}

export default defineConfig(({ command, isSsrBuild, mode }) => {
  if (command === 'build') pruefeProduktion(mode)
  return {
    // Absolut, nicht './': die Seiten einer Bäckerei liegen auch unter /b/<slug>/verwaltung.
    base: '/',
    plugins: [
      react(),
      manifestApi(mode),
      !isSsrBuild && VitePWA({
        registerType: 'autoUpdate',
        // Die Symbole erfasst schon globPatterns; sonst stünden sie doppelt im Precache.
        includeManifestIcons: false,
        includeAssets: ['robots.txt'],
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          // Der HEIC-Decoder (gut 3 MB) kommt nur, wenn jemand ein iPhone-Foto hochlädt – nicht in den Offline-Speicher.
          // Verwaltung, Konto und Anmeldung braucht die Kundschaft nie: Sie kämen sonst beim ersten Besuch eines
          // Zettels mit (gut 700 KB gzip über mobile Daten). Wer sie öffnet, holt sie einmal und dann aus dem Cache.
          globIgnores: ['**/screenshots/**', '**/beispielfotos/**', '**/heic-to-*.js', '**/Verwaltung-*.js', '**/verwaltung-*.js',
            '**/Auswertung-*.js', '**/Werbung-*.js', '**/Registrieren-*.js', '**/AnmeldenPlattform-*.js', '**/EinladungSeite-*.js', '**/konto-*.js', '**/auth-*.js', '**/team-*.js', '**/useKonto-*.js', '**/Firmen-*.js', '**/FirmenSeite-*.js', '**/DauerFormular-*.js', '**/firma-*.js', '**/firmen-*.js'],
          runtimeCaching: [{
            // Dateien unter /assets/ tragen ihren Hash im Namen und ändern sich nie.
            urlPattern: ({ url }) => url.pathname.startsWith('/assets/'),
            handler: 'CacheFirst',
            options: { cacheName: 'assets', expiration: { maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 * 60 } },
          }, {
            // Adressregister für die Tour: auch im Funkloch da, im Hintergrund aufgefrischt (neuer Stichtag).
            urlPattern: ({ url }) => url.pathname.startsWith('/adressen/'),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'adressen', expiration: { maxEntries: 40 }, cacheableResponse: { statuses: [200] } },
          }],
          navigateFallback: '/index.html',
          // Dateien und Endpunkte, die Vercel selbst ausliefert, darf der Service Worker nicht durch die App ersetzen.
          navigateFallbackDenylist: [/^\/api\//, /\.(xml|txt|json|webmanifest)$/, /^\/lizenzen\//],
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
  }
})
