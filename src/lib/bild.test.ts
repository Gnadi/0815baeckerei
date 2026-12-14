import { describe, expect, it } from 'vitest'
import { umbrich } from './bild'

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
