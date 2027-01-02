import { describe, expect, it } from 'vitest'
import type { Punkt } from './adressregister'
import { kurzerWeg, weglaenge } from './route'

/** Zufällig, aber jedes Mal gleich. */
function punkte(n: number, stand = 7): Punkt[] {
  const zufall = () => { stand = (stand * 1103515245 + 12345) % 2 ** 31; return stand / 2 ** 31 }
  return Array.from({ length: n }, () => [Math.round(zufall() * 2000), Math.round(zufall() * 2000)] as const)
}
const laenge = (p: Punkt[], start: Punkt, weg: number[]) => weglaenge([start, ...weg.map((i) => p[i])])
function* alleWege(rest: number[], bisher: number[] = []): Generator<number[]> {
  if (!rest.length) yield bisher
  for (const i of rest) yield* alleWege(rest.filter((x) => x !== i), [...bisher, i])
}

describe('kurzerWeg', () => {
  it('fährt eine Straße der Reihe nach ab', () => {
    expect(kurzerWeg([[300, 0], [100, 0], [400, 0], [200, 0]], [0, 0])).toEqual([1, 3, 0, 2])
  })
  it('leer, ein Halt, mehrere Halte im selben Haus', () => {
    expect(kurzerWeg([], [0, 0])).toEqual([])
    expect(kurzerWeg([[5, 5]], null)).toEqual([0])
    expect(kurzerWeg([[5, 5], [5, 5], [5, 5]], [0, 0])).toEqual([0, 1, 2])
  })
  it('ohne Start beginnt der Weg beim ersten Halt', () => {
    expect(kurzerWeg([[0, 0], [300, 0], [100, 0]], null)).toEqual([0, 2, 1])
  })
  it('besucht jeden Halt genau einmal und rechnet immer gleich', () => {
    const p = punkte(120)
    const weg = kurzerWeg(p, [0, 0])
    expect([...weg].sort((a, b) => a - b)).toEqual(p.map((_, i) => i))
    expect(kurzerWeg(p, [0, 0])).toEqual(weg)
  })
  it('liegt bei kleinen Touren nah am besten Weg', () => {
    for (let s = 1; s <= 12; s++) {
      const p = punkte(7, s * 1000)
      const bester = Math.min(...[...alleWege(p.map((_, i) => i))].map((w) => laenge(p, [0, 0], w)))
      expect(laenge(p, [0, 0], kurzerWeg(p, [0, 0]))).toBeLessThanOrEqual(bester * 1.15)
    }
  })
})
