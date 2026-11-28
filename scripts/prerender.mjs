// Fügt die vorgerenderte Startseite der Plattform in dist/index.html ein, bettet das CSS ein
// und lädt die wichtigsten Schriften vor. Auf der Adresse einer Bäckerei blendet ein
// Inline-Skript in index.html die Startseite aus und zeigt bis zum Start einen leeren Zettel.
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { loadEnv } from 'vite'
import { render } from '../dist-ssr/entry-server.js'
import { cspFuer, skriptHashes } from './csp.mjs'

const pfad = 'dist/index.html'
let html = readFileSync(pfad, 'utf8')

const schriften = readdirSync('dist/assets').filter((f) =>
  /^zettel-(serif|titel)-[\w-]{8}\.woff2$/.test(f),
)
const preload = schriften
  .map((f) => `<link rel="preload" href="/assets/${f}" as="font" type="font/woff2" crossorigin />`)
  .join('\n    ')

// CSS direkt ins HTML: spart eine blockierende Anfrage.
const cssLink = html.match(/<link rel="stylesheet"[^>]*href="\/assets\/([^"]+\.css)"[^>]*>/)
if (cssLink) {
  const css = readFileSync(`dist/assets/${cssLink[1]}`, 'utf8')
  html = html.replace(cssLink[0], `<style>${css}</style>`)
}

if (!html.includes('<!--vorab-->')) throw new Error('prerender: Platzhalter <!--vorab--> fehlt in index.html')
html = html
  .replace('</title>', `</title>\n    ${preload}`)
  .replace('<!--vorab-->', `<div class="vorab-landing">${render()}</div>`)

// Die CSP zuletzt: Sie braucht die Hashes der Inline-Skripte, wie sie am Ende im HTML stehen.
const env = { ...loadEnv(process.env.MODE || 'production', process.cwd(), 'VITE_'), ...process.env }
const csp = cspFuer(env, skriptHashes(html))
html = html.replace(/(<meta charset="UTF-8" \/>)/, `$1\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`)
if (!html.includes('Content-Security-Policy')) throw new Error('prerender: CSP nicht eingefügt')
// Ohne Betreiberangaben fehlen Impressum und Teile der Datenschutzerklärung – für den echten
// Betrieb Pflicht. Nur eine Warnung, damit Emulator-Builds und CI ohne sie laufen.
if (!env.VITE_BETREIBER_NAME || !env.VITE_BETREIBER_ANSCHRIFT || !env.VITE_BETREIBER_EMAIL) {
  console.warn('prerender: WARNUNG – VITE_BETREIBER_NAME/ANSCHRIFT/EMAIL fehlen, Impressum und Datenschutz sind unvollständig')
}

writeFileSync(pfad, html)
rmSync('dist-ssr', { recursive: true, force: true })
console.log(`prerender: ${schriften.length} Schriften vorgeladen, CSS ${cssLink ? 'eingebettet' : 'nicht gefunden'}, ${Math.round(html.length / 1024)} KB HTML`)
