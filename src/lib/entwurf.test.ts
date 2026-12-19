import { beforeEach, describe, expect, it } from 'vitest'
import { liesEntwurf, merkeEntwurf } from './entwurf'

// Ein einfacher sessionStorage für Node: Die Tests laufen ohne Browser.
const speicher = new Map<string, string>()
beforeEach(() => {
  speicher.clear()
  Object.assign(globalThis, {
    window: { sessionStorage: { getItem: (k: string) => speicher.get(k) ?? null, setItem: (k: string, v: string) => speicher.set(k, v) } },
  })
})

const T0 = Date.UTC(2026, 11, 4, 8, 0)

describe('Entwurf des Zettels', () => {
  it('übersteht den Weg zum Impressum und zurück, je Bäckerei', () => {
    merkeEntwurf('kornblume', { korb: { semmel: 3 }, daten: { name: 'Anna', abo: true }, tag: '2026-12-05' }, T0)
    expect(liesEntwurf('kornblume', T0 + 60_000)).toEqual({ korb: { semmel: 3 }, daten: { name: 'Anna', abo: true }, tag: '2026-12-05', abgegeben: undefined })
    expect(liesEntwurf('nachbar', T0)).toBeNull()
  })

  it('merkt den Abriss, damit „Zurück“ nicht zu einem leeren Zettel führt', () => {
    const abgegeben = { nummer: 'K-1234', korb: { semmel: 1 }, daten: { name: 'Anna' } as never, liefertag: '2026-12-05', link: '/bestellung/x?k=y' }
    merkeEntwurf('kornblume', { korb: {}, daten: {}, tag: null, abgegeben }, T0)
    expect(liesEntwurf('kornblume', T0)?.abgegeben).toEqual(abgegeben)
  })

  it('verfällt nach zwölf Stunden', () => {
    merkeEntwurf('kornblume', { korb: { semmel: 3 }, daten: {}, tag: null }, T0)
    expect(liesEntwurf('kornblume', T0 + 13 * 3_600_000)).toBeNull()
  })

  it('nimmt aus dem Speicher nur, was passt', () => {
    speicher.set('semmelpost:entwurf:kornblume', JSON.stringify({
      zeit: T0, korb: { semmel: 2, brot: -1, torte: 'viel', kipferl: 1.5 }, daten: { name: 7, email: 'a@b.at', zahlung: 'gold', geheim: 'x' },
      tag: 'morgen', abgegeben: { nummer: 'K-1', liefertag: '2026-12-05', link: 'https://boese.example' },
    }))
    const e = liesEntwurf('kornblume', T0)
    expect(e).toMatchObject({ korb: { semmel: 2 }, daten: { email: 'a@b.at' }, tag: null })
    expect(e?.daten).not.toHaveProperty('geheim')
    expect(e?.abgegeben?.link).toBeUndefined()
    speicher.set('semmelpost:entwurf:kornblume', '{kaputt')
    expect(liesEntwurf('kornblume', T0)).toBeNull()
  })
})
