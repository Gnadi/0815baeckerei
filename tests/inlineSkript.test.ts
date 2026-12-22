import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { zielAus } from '../src/lib/ziel'

// Das Inline-Skript in index.html baut zielAus (src/lib/ziel.ts) und browserSprache (src/i18n/index.ts) nach, damit
// vor dem JavaScript nichts Falsches aufblitzt. Hier läuft es mit Attrappen gegen dieselben Fälle.

const HD = 'semmelpost.at'
const skript = (() => {
  const html = readFileSync('index.html', 'utf8')
  const treffer = /<script>([\s\S]*?)<\/script>/.exec(html)
  if (!treffer) throw new Error('Kein Inline-Skript in index.html')
  return treffer[1].replaceAll('%VITE_HAUPTDOMAIN%', HD)
})()

interface Browser { sprachen?: string[]; gemerkt?: string | null; suche?: string; agent?: string }

/** Führt das Skript aus und gibt data-ziel zurück ('' ohne) und ob es Firestore vorab verbindet. */
function fuehreAus(hostname: string, pathname: string, b: Browser = {}) {
  const attribute: Record<string, string> = {}
  const links: unknown[] = []
  runInNewContext(skript, {
    location: { hostname, pathname, search: b.suche ?? '' },
    navigator: { userAgent: b.agent ?? 'Mozilla/5.0', languages: b.sprachen ?? ['de-AT'], language: (b.sprachen ?? ['de-AT'])[0] },
    localStorage: { getItem: () => b.gemerkt ?? null },
    document: {
      documentElement: { setAttribute: (k: string, v: string) => { attribute[k] = v } },
      createElement: () => ({}),
      head: { appendChild: (l: unknown) => links.push(l) },
    },
  })
  return { ziel: attribute['data-ziel'] ?? '', vorab: links.length > 0 }
}

const FAELLE: [string, string][] = [
  ['huber.semmelpost.at', '/verwaltung'], ['Huber.Semmelpost.at', '/'], ['huber.localhost', '/'],
  ['semmelpost.at', '/'], ['www.semmelpost.at', '/'], ['localhost', '/'], ['semmelpost-git-x.vercel.app', '/'],
  ['127.0.0.1', '/'], ['a.b.semmelpost.at', '/'], ['semmelpost.at.evil.com', '/'],
  ['localhost', '/b/huber/verwaltung'], ['localhost', '/b/NICHT_OK'], ['semmelpost.at', '/demo'], ['semmelpost.at', '/demo/x'],
  ['semmelpost.at', '/demonstration'], ['semmelpost.at', '/registrieren'],
]

describe('Inline-Skript in index.html', () => {
  it('erkennt Bäckerei-Adressen wie zielAus', () => {
    for (const [host, pfad] of FAELLE) {
      const z = zielAus(host, pfad, HD)
      const erwartet = z.art === 'baeckerei' ? 'baeckerei' : pfad === '/' ? '' : 'seite'
      expect(fuehreAus(host, pfad).ziel, `${host}${pfad}`).toBe(erwartet)
    }
  })
  it('verbindet Firestore vorab nur für echte Bäckereien, nicht für die Demo', () => {
    expect(fuehreAus('huber.semmelpost.at', '/').vorab).toBe(true)
    expect(fuehreAus('semmelpost.at', '/demo').vorab).toBe(false)
    expect(fuehreAus('semmelpost.at', '/').vorab).toBe(false)
  })
  it('zeigt die deutsche Startseite nur, wenn sie deutsch bleibt (wie browserSprache)', () => {
    expect(fuehreAus(HD, '/', { sprachen: ['de-AT', 'en'] }).ziel).toBe('')
    expect(fuehreAus(HD, '/', { sprachen: ['en-GB'] }).ziel).toBe('seite')
    expect(fuehreAus(HD, '/', { sprachen: ['fr', 'en'] }).ziel).toBe('seite')
    expect(fuehreAus(HD, '/', { sprachen: ['fr'] }).ziel).toBe('')
    expect(fuehreAus(HD, '/', { sprachen: ['en'], gemerkt: 'de' }).ziel).toBe('')
    expect(fuehreAus(HD, '/', { sprachen: ['de'], gemerkt: 'en' }).ziel).toBe('seite')
    expect(fuehreAus(HD, '/', { sprachen: ['de'], suche: '?lang=en' }).ziel).toBe('seite')
    expect(fuehreAus(HD, '/', { sprachen: ['en'], agent: 'Googlebot/2.1' }).ziel).toBe('')
  })
})
