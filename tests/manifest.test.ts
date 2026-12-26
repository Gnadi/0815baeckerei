import { describe, expect, it } from 'vitest'
import { antwort, basisFuer, ladeOeffentlich, manifestFuer, SLUG_MUSTER, umgebungAus, type Umgebung } from '../api/manifest'
import { SLUG_MUSTER as ORIGINAL } from '../src/shared/subdomain'

const U: Umgebung = { projekt: 'demo-semmelpost', firestore: 'http://firestore.test', hauptdomain: 'semmelpost.at' }

/** Ein falsches Firestore: kennt eine Adresse und eine Seite. */
function holen(seite: Record<string, unknown> | null) {
  const aufrufe: string[] = []
  const f = async (url: string) => {
    aufrufe.push(url)
    if (url.includes('/subdomains/kornblume?')) return { ok: true, status: 200, json: async () => ({ fields: { baeckereiId: { stringValue: 'b1' } } }) }
    if (url.includes('/baeckereiSeiten/b1?') && seite) return { ok: true, status: 200, json: async () => ({ fields: seite }) }
    return { ok: false, status: 404, json: async () => ({}) }
  }
  return Object.assign(f, { aufrufe })
}

describe('Manifest pro Bäckerei', () => {
  it('schickt keinen API-Schlüssel mit: der ist auf die Referrer der Seite beschränkt', async () => {
    const h = holen(null)
    await ladeOeffentlich('kornblume', umgebungAus({ VITE_FIREBASE_API_KEY: 'AIza-geheim' }), h)
    expect(h.aufrufe.join()).not.toContain('key=')
  })
  it('nimmt das Adressmuster aus src/shared/subdomain.ts', () => {
    expect(SLUG_MUSTER.source).toBe(ORIGINAL.source)
  })

  it('Name, Sprache und App-Symbol der Bäckerei', async () => {
    const h = holen({ name: { stringValue: 'Backstube Kornblume' }, sprache: { stringValue: 'de' }, symbolUrl: { stringValue: 'https://speicher.test/s.png' } })
    const r = await antwort(new URL('https://kornblume.semmelpost.at/api/manifest?slug=kornblume'), 'kornblume.semmelpost.at', U, h)
    expect(r.headers.get('Content-Type')).toContain('application/manifest+json')
    const m = await r.json()
    expect(m).toMatchObject({ name: 'Backstube Kornblume', start_url: '/', scope: '/', id: '/' })
    expect(m.icons.map((i: { src: string }) => i.src)).toEqual(['https://speicher.test/s.png', 'https://speicher.test/s.png'])
    expect(h.aufrufe[1]).toContain('mask.fieldPaths=name')
  })

  it('ohne Symbol oder ohne Bäckerei die Semmelpost-Symbole', async () => {
    const ohne = await (await antwort(new URL('https://x/api/manifest?slug=kornblume'), 'kornblume.semmelpost.at', U, holen({ name: { stringValue: 'K' } }))).json()
    expect(ohne.icons[0].src).toBe('/semmelpost-icon-192.png')
    const unbekannt = await antwort(new URL('https://x/api/manifest?slug=huber'), 'huber.semmelpost.at', U, holen(null))
    expect((await unbekannt.json()).name).toBe('Semmelpost')
    expect(unbekannt.headers.get('Cache-Control')).toBe('public, max-age=60')
  })

  it('lehnt ungültige Adressen ab, ohne Firestore zu fragen', async () => {
    const h = holen(null)
    for (const slug of ['', '../geheim', 'A', 'x'.repeat(41)]) {
      expect((await antwort(new URL(`https://x/api/manifest?slug=${encodeURIComponent(slug)}`), 'x', U, h)).status).toBe(400)
    }
    expect(h.aufrufe).toEqual([])
  })

  it('übernimmt keine fremden Symbol-Adressen und keine überlangen Namen', async () => {
    const m = await (await antwort(new URL('https://x/api/manifest?slug=kornblume'), 'kornblume.localhost:5173', U,
      holen({ name: { stringValue: 'N'.repeat(500) }, symbolUrl: { stringValue: 'javascript:alert(1)' } }))).json()
    expect(m.name).toHaveLength(80)
    expect(m.icons[0].src).toBe('/semmelpost-icon-192.png')
  })

  it('Startadresse je nach Host', () => {
    expect(basisFuer('kornblume', 'kornblume.semmelpost.at', 'semmelpost.at')).toBe('')
    expect(basisFuer('kornblume', 'kornblume.localhost:5173', 'semmelpost.at')).toBe('')
    expect(basisFuer('kornblume', 'semmelpost-git-x.vercel.app', 'semmelpost.at')).toBe('/b/kornblume')
    expect(manifestFuer(null, '/b/kornblume')).toMatchObject({ start_url: '/b/kornblume/', scope: '/b/kornblume/' })
  })
})
