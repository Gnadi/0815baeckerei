import { describe, expect, it } from 'vitest'
import { mitQuelle, pruefeQuelle, QUELLEN } from './quellen'

describe('pruefeQuelle', () => {
  it('nimmt nur Bekanntes', () => {
    for (const q of QUELLEN) expect(pruefeQuelle(q)).toBe(q)
    for (const q of ['', 'Flyer', 'flyer ', '<script>', 'x'.repeat(500), 5, null, undefined, {}]) expect(pruefeQuelle(q)).toBeNull()
  })
  it('hängt die Quelle an einen Link', () => {
    expect(mitQuelle('https://kornblume.semmelpost.at', 'flyer')).toBe('https://kornblume.semmelpost.at?q=flyer')
    expect(mitQuelle('https://x.at/?a=1', 'karte')).toBe('https://x.at/?a=1&q=karte')
  })
})
