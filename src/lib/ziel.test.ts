import { describe, expect, it } from 'vitest'
import html from '../../index.html?raw'
import { SLUG_MUSTER } from '../shared/subdomain'
import { baeckereiUrl, plattformUrl, slugAusHost, zielAus } from './ziel'

const HD = 'semmelpost.at'

describe('slugAusHost', () => {
  it('liest die Bäckerei aus der Subdomain', () => {
    expect(slugAusHost('huber.semmelpost.at', HD)).toBe('huber')
    expect(slugAusHost('Huber.Semmelpost.at', HD)).toBe('huber')
    expect(slugAusHost('huber.localhost', HD)).toBe('huber')
  })
  it('keine Bäckerei auf der Hauptdomain, www, Vorschauen und tieferen Subdomains', () => {
    for (const host of ['semmelpost.at', 'www.semmelpost.at', 'localhost', 'semmelpost-git-x.vercel.app', '127.0.0.1', 'a.b.semmelpost.at', 'semmelpost.at.evil.com']) {
      expect(slugAusHost(host, HD)).toBeNull()
    }
  })
})

describe('zielAus', () => {
  it('Subdomain', () => {
    expect(zielAus('huber.semmelpost.at', '/verwaltung', HD)).toEqual({ art: 'baeckerei', slug: 'huber', basis: '', demo: false })
  })
  it('Pfad /b/<slug> als Ersatz', () => {
    expect(zielAus('localhost', '/b/huber/verwaltung', HD)).toEqual({ art: 'baeckerei', slug: 'huber', basis: '/b/huber', demo: false })
    expect(zielAus('localhost', '/b/NICHT_OK', HD)).toEqual({ art: 'plattform' })
  })
  it('Demo', () => {
    expect(zielAus('semmelpost.at', '/demo', HD)).toMatchObject({ slug: 'demo', basis: '/demo', demo: true })
    expect(zielAus('semmelpost.at', '/demonstration', HD)).toEqual({ art: 'plattform' })
  })
  it('sonst die Plattform', () => {
    expect(zielAus('semmelpost.at', '/', HD)).toEqual({ art: 'plattform' })
  })
})

describe('plattformUrl', () => {
  it('führt von der Subdomain zurück auf die Hauptdomain', () => {
    expect(plattformUrl({ hostname: 'huber.semmelpost.at', protocol: 'https:', port: '' }, HD)).toBe('https://semmelpost.at/')
    expect(plattformUrl({ hostname: 'huber.localhost', protocol: 'http:', port: '5173' }, HD)).toBe('http://localhost:5173/')
    expect(plattformUrl({ hostname: 'localhost', protocol: 'http:', port: '5173' }, HD)).toBe('/')
  })
})

describe('baeckereiUrl', () => {
  it('Subdomain auf der Hauptdomain und unter localhost', () => {
    expect(baeckereiUrl('kornblume', '/verwaltung', { hostname: 'semmelpost.at', protocol: 'https:', port: '' }, HD)).toBe('https://kornblume.semmelpost.at/verwaltung')
    expect(baeckereiUrl('kornblume', '/', { hostname: 'localhost', protocol: 'http:', port: '5173' }, HD)).toBe('http://kornblume.localhost:5173/')
  })
  it('sonst über den Pfad', () => {
    expect(baeckereiUrl('kornblume', '/verwaltung', { hostname: 'semmelpost-git-x.vercel.app', protocol: 'https:', port: '' }, HD)).toBe('/b/kornblume/verwaltung')
  })
})

describe('Inline-Skript in index.html', () => {
  // AGENTS.md: Die Adress-Erkennung gibt es zweimal. Weicht das Muster ab, blendet index.html die
  // vorgerenderte Startseite aus, obwohl ziel.ts die Plattform zeigt – zu sehen wäre nur leeres Papier.
  it('prüft Slugs mit demselben Muster wie ziel.ts', () => {
    const muster = html.match(/var slug = \/(.+)\/\n/)?.[1]
    expect(muster).toBe(SLUG_MUSTER.source)
  })
})
