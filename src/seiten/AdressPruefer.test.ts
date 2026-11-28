import { describe, expect, it } from 'vitest'
import { istReserviert, istSlug } from '../shared/subdomain'
import { vorschlaege } from './AdressPruefer'

describe('Ausweichadressen', () => {
  it('schlägt gültige, andere Adressen vor', () => {
    expect(vorschlaege('kornblume')).toEqual(['baeckerei-kornblume', 'kornblume-baeckerei', 'kornblume-backstube', 'kornblume-brot'])
    for (const s of vorschlaege('x'.repeat(40))) expect(istSlug(s) && !istReserviert(s)).toBe(true)
  })
  it('verdoppelt „baeckerei“ nicht', () => {
    expect(vorschlaege('baeckerei-huber')).not.toContain('baeckerei-baeckerei-huber')
    expect(vorschlaege('baeckerei-huber')).not.toContain('baeckerei-huber')
  })
})
