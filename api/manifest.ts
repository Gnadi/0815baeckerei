// Das Web-App-Manifest einer Bäckerei: Wer den Zettel auf dem Handy installiert, bekommt den
// Namen und das Logo der Bäckerei statt „Semmelpost“. Läuft als Vercel Function
// (GET /api/manifest?slug=…) und im Vite-Dev-Server (vite.config.ts).
//
// Bewusst ohne Importe aus dem Projekt: Vercel übersetzt Functions Datei für Datei, und
// ESM-Importe ohne Dateiendung laufen dort nicht. Das Muster für Adressen ist deshalb eine
// Kopie von SLUG_MUSTER (src/shared/subdomain.ts); tests/manifest.test.ts prüft, dass beide gleich sind.
// Gelesen wird nur, was ohnehin öffentlich ist (`subdomains/`, `baeckereiSeiten/`), über die
// REST-Schnittstelle ohne Anmeldung – es gelten dieselben Regeln wie für den Browser.

export const SLUG_MUSTER = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])$/

export interface Umgebung {
  projekt: string
  /** z. B. https://firestore.googleapis.com oder http://127.0.0.1:8080 (Emulator) */
  firestore: string
  hauptdomain: string
  apiKey?: string
}

export interface Oeffentlich {
  name: string
  sprache: 'de' | 'en'
  symbolUrl: string | null
}

type Holen = (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>

/** Die Umgebung aus Umgebungsvariablen (Vercel: dieselben VITE_-Werte wie im Build). */
export function umgebungAus(env: Record<string, string | undefined>): Umgebung {
  return {
    projekt: env.VITE_FIREBASE_PROJECT_ID || 'demo-semmelpost',
    firestore: env.VITE_USE_EMULATOR === 'true' ? 'http://127.0.0.1:8080' : 'https://firestore.googleapis.com',
    hauptdomain: env.VITE_HAUPTDOMAIN || 'semmelpost.at',
    apiKey: env.VITE_FIREBASE_API_KEY || undefined,
  }
}

const text = (felder: Record<string, { stringValue?: unknown }> | undefined, feld: string) => {
  const v = felder?.[feld]?.stringValue
  return typeof v === 'string' ? v : null
}

async function dokument(u: Umgebung, pfad: string, felder: string[], holen: Holen) {
  const q = new URLSearchParams(felder.map((f) => ['mask.fieldPaths', f]))
  if (u.apiKey) q.set('key', u.apiKey)
  const r = await holen(`${u.firestore}/v1/projects/${encodeURIComponent(u.projekt)}/databases/(default)/documents/${pfad}?${q}`)
  if (!r.ok) return null
  return ((await r.json()) as { fields?: Record<string, { stringValue?: unknown }> }).fields ?? {}
}

/** Name, Sprache und App-Symbol der Bäckerei unter dieser Adresse, oder null. */
export async function ladeOeffentlich(slug: string, u: Umgebung, holen: Holen = fetch): Promise<Oeffentlich | null> {
  const id = text((await dokument(u, `subdomains/${slug}`, ['baeckereiId'], holen)) ?? undefined, 'baeckereiId')
  if (!id || !/^[A-Za-z0-9_-]{1,100}$/.test(id)) return null
  const s = await dokument(u, `baeckereiSeiten/${id}`, ['name', 'sprache', 'symbolUrl'], holen)
  const name = text(s ?? undefined, 'name')
  if (!s || !name) return null
  const symbol = text(s, 'symbolUrl')
  return { name: name.slice(0, 80), sprache: text(s, 'sprache') === 'en' ? 'en' : 'de', symbolUrl: symbol && /^https?:\/\//.test(symbol) ? symbol : null }
}

// Die einzigen Texte außerhalb von src/locales: Diese Datei darf nichts importieren (siehe oben).
const BESCHREIBUNG = {
  de: (name: string) => `Frühstück von ${name} bis zum Vorabend bestellen – morgens hängt das Sackerl an der Tür.`,
  en: (name: string) => `Order breakfast from ${name} until the evening before – it's at your door in the morning.`,
}

const SEMMELPOST_SYMBOLE = [
  { src: '/semmelpost-icon-192.png', sizes: '192x192', type: 'image/png' },
  { src: '/semmelpost-icon-512.png', sizes: '512x512', type: 'image/png' },
  { src: '/semmelpost-icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
]

/** Das Manifest; ohne Bäckerei (unbekannt, Fehler) das von Semmelpost mit dieser Startadresse. */
export function manifestFuer(b: Oeffentlich | null, basis: string) {
  const start = `${basis}/`
  const name = b?.name ?? 'Semmelpost'
  return {
    id: start,
    name,
    // Unter dem Symbol ist Platz für etwa zwölf Zeichen; längere Namen kürzt das Handy selbst.
    short_name: name,
    description: BESCHREIBUNG[b?.sprache ?? 'de'](name),
    lang: b?.sprache === 'en' ? 'en' : 'de-AT',
    dir: 'ltr',
    categories: ['food', 'shopping'],
    theme_color: '#e7dfcf',
    background_color: '#e7dfcf',
    display: 'standalone',
    orientation: 'portrait',
    start_url: start,
    scope: start,
    icons: b?.symbolUrl
      ? [
          { src: b.symbolUrl, sizes: '512x512', type: 'image/png' },
          { src: b.symbolUrl, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ]
      : SEMMELPOST_SYMBOLE,
  }
}

/**
 * Auf der eigenen Subdomain liegt die Bäckerei unter /, sonst (Vercel-Vorschau, IP) unter
 * /b/<slug> – wie baeckereiUrl in src/lib/ziel.ts.
 */
export function basisFuer(slug: string, host: string, hauptdomain: string): string {
  const h = host.toLowerCase().replace(/:\d+$/, '')
  return h === `${slug}.${hauptdomain}` || h === `${slug}.localhost` ? '' : `/b/${slug}`
}

export async function antwort(url: URL, host: string, u: Umgebung, holen: Holen = fetch): Promise<Response> {
  const slug = url.searchParams.get('slug') ?? ''
  if (!SLUG_MUSTER.test(slug)) return new Response('Unbekannte Adresse', { status: 400 })
  const b = await ladeOeffentlich(slug, u, holen).catch(() => null)
  return new Response(JSON.stringify(manifestFuer(b, basisFuer(slug, host, u.hauptdomain))), {
    headers: {
      'Content-Type': 'application/manifest+json; charset=utf-8',
      // Kurz im Browser, länger im CDN: Ein neues Logo erscheint nach spätestens zehn Minuten.
      'Cache-Control': b ? 'public, max-age=300, s-maxage=600, stale-while-revalidate=86400' : 'public, max-age=60',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

/** Vercel Function (Node, Web-Handler). */
export function GET(request: Request): Promise<Response> {
  const url = new URL(request.url)
  return antwort(url, request.headers.get('host') ?? url.host, umgebungAus(process.env))
}
