// Fügt die vorgerenderte Startseite der Plattform in dist/index.html ein, bettet das CSS ein
// und lädt die wichtigsten Schriften vor. Auf der Adresse einer Bäckerei blendet ein
// Inline-Skript in index.html die Startseite aus und zeigt bis zum Start einen leeren Zettel.
import { createHash } from 'node:crypto'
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

// Der Service Worker hat die Revision von index.html vor dem Vorrendern berechnet. Ohne neue Revision bekäme,
// wer die Seite schon installiert hat, eine Änderung, die nur hier passiert (CSP, vorgerendertes HTML), nie zu sehen.
const sw = readFileSync('dist/sw.js', 'utf8')
const revision = createHash('md5').update(html).digest('hex')
const neuerSw = sw.replace(/(\{url:"index\.html",revision:")[0-9a-f]+(")/, `$1${revision}$2`)
if (neuerSw === sw) throw new Error('prerender: Eintrag für index.html in dist/sw.js nicht gefunden')
writeFileSync('dist/sw.js', neuerSw)

// Sitemap, robots.txt und llms.txt mit der Hauptdomain dieses Builds. Nur die Seiten der
// Plattform: Die Zettel der Bäckereien liegen auf eigenen Subdomains, für die eine Sitemap auf
// der Hauptdomain nicht zählt. Ohne lastmod – ein Build-Datum wäre bei jedem Deploy „neu“ und
// brächte Google bei, dem Feld nicht zu trauen.
const domain = env.VITE_HAUPTDOMAIN || 'semmelpost.at'
const seiten = ['/', '/demo', '/registrieren', '/anmelden', '/impressum', '/datenschutz', '/nutzungsbedingungen', '/auftragsverarbeitung']
writeFileSync('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${seiten.map((s) => `  <url><loc>https://${domain}${s}</loc></url>`).join('\n')}
</urlset>
`)
const robots = readFileSync('dist/robots.txt', 'utf8').trimEnd()
writeFileSync('dist/robots.txt', `${robots}\n\nSitemap: https://${domain}/sitemap.xml\n`)
writeFileSync('dist/llms.txt', readFileSync('dist/llms.txt', 'utf8').replaceAll('%HAUPTDOMAIN%', domain))
rmSync('dist-ssr', { recursive: true, force: true })
console.log(`prerender: ${schriften.length} Schriften vorgeladen, CSS ${cssLink ? 'eingebettet' : 'nicht gefunden'}, ${Math.round(html.length / 1024)} KB HTML`)
