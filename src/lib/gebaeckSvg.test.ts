import { describe, expect, it } from 'vitest'
import { FORMEN } from '../shared/typen'
import { FEST_FORMEN } from '../shared/beitraege'
import { gebaeckSvg } from './gebaeckSvg'

describe('gebaeckSvg', () => {
  it('zeichnet jede Form als eigenständiges SVG ohne CSS-Variablen', () => {
    for (const form of [...FORMEN, ...FEST_FORMEN]) {
      const svg = gebaeckSvg(form)
      expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/)
      expect(svg).toContain('class="l"')
      expect(svg).not.toContain('var(--')
    }
  })
})
