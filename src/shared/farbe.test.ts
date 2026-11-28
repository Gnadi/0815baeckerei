import { describe, expect, it } from 'vitest'
import { kontrast, lesbar, MIN_KONTRAST, PAPIER } from './farbe'

describe('Akzentfarbe', () => {
  it('rechnet Kontrast wie WCAG', () => {
    expect(kontrast('#000000', '#ffffff')).toBeCloseTo(21, 0)
    expect(kontrast('#ffffff', '#ffffff')).toBeCloseTo(1, 5)
  })
  it('lässt dunkle Farben, dunkelt helle ab', () => {
    expect(lesbar('#2d47a8')).toBe('#2d47a8')
    const gelb = lesbar('#f5d90a')!
    expect(gelb).not.toBe('#f5d90a')
    expect(kontrast(gelb, PAPIER)).toBeGreaterThanOrEqual(MIN_KONTRAST)
    expect(kontrast(lesbar('#ffffff')!, PAPIER)).toBeGreaterThanOrEqual(MIN_KONTRAST)
  })
  it('Ungültiges wird null', () => {
    for (const f of ['rot', '#fff', '#12345g', null, 42]) expect(lesbar(f)).toBeNull()
  })
})
