import { describe, expect, it } from 'vitest'
import { anfangsbuchstabe, passend, umbrich } from './bild'

const misst = (s: string) => s.length * 10

describe('umbrich', () => {
  it('bricht an Wortgrenzen um', () => {
    expect(umbrich('eins zwei drei vier', 90, misst)).toEqual(['eins zwei', 'drei vier'])
  })
  it('lässt ein zu langes Wort stehen, statt endlos zu brechen', () => {
    expect(umbrich('Donaudampfschifffahrt ja', 50, misst)).toEqual(['Donaudampfschifffahrt', 'ja'])
  })
  it('behält Absätze und überspringt leere Zeilen', () => {
    expect(umbrich('a b\n\nc', 1000, misst)).toEqual(['a b', 'c'])
    expect(umbrich('', 100, misst)).toEqual([])
  })
})

describe('anfangsbuchstabe', () => {
  it('nimmt den ersten Buchstaben groß, auch bei Umlauten', () => {
    expect(anfangsbuchstabe('Backstube Kornblume')).toBe('B')
    expect(anfangsbuchstabe('  österreicher Brot')).toBe('Ö')
    expect(anfangsbuchstabe('')).toBe('')
  })
})

describe('passend', () => {
  const misstPx = (s: string, px: number) => s.length * px * 0.5
  it('nimmt die größte Schrift, bei der alles in die Zeilen passt', () => {
    const r = passend('Jetzt auch am Sonntag', 600, 2, 150, 60, misstPx)
    expect(r.zeilen.length).toBeLessThanOrEqual(2)
    expect(r.zeilen.every((z) => misstPx(z, r.px) <= 600)).toBe(true)
    // Vier Pixel größer passt es nicht mehr.
    const groesser = umbrich('Jetzt auch am Sonntag', 600, (s) => misstPx(s, r.px + 4))
    expect(r.px === 150 || groesser.length > 2 || groesser.some((z) => misstPx(z, r.px + 4) > 600)).toBe(true)
  })
  it('fällt auf die kleinste Schrift zurück, wenn nichts passt', () => {
    expect(passend('Donaudampfschifffahrtsgesellschaft', 100, 1, 150, 60, misstPx).px).toBe(60)
  })
})
