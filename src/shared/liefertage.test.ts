import { describe, expect, it } from 'vitest'
import { tageKurz } from './liefertage'

const namen = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa']
const name = (w: number) => namen[w]

describe('tageKurz', () => {
  it('fasst drei und mehr Tage in Folge zu einer Spanne zusammen', () => {
    expect(tageKurz([2, 3, 4, 5, 6, 0], name)).toBe('Di–So')
    expect(tageKurz([1, 2, 3, 5, 6], name)).toBe('Mo–Mi, Fr, Sa')
  })
  it('lässt zwei Tage und Einzelne stehen, mit Montag zuerst', () => {
    expect(tageKurz([0, 6], name)).toBe('Sa, So')
    expect(tageKurz([0, 3, 3], name)).toBe('Mi, So')
    expect(tageKurz([], name)).toBe('')
  })
})
