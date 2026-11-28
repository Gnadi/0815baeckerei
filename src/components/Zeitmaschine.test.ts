import { describe, expect, it } from 'vitest'
import { DEMO_BAECKEREI } from '../demo/demoDaten'
import { tagesStand } from '../shared/liefertage'
import { ZEITPUNKTE } from './Zeitmaschine'

describe('Zeitmaschine (Demo)', () => {
  it('jeder Knopf zeigt eine andere Phase', () => {
    const e = DEMO_BAECKEREI.einstellungen
    for (const basis of [new Date(2026, 10, 28, 12), new Date(2026, 10, 30, 9), new Date(2026, 11, 2, 19)]) {
      const phasen = ZEITPUNKTE.filter((z) => z.id !== 'jetzt').map((z) => tagesStand(z.zeit(basis, e)!, e)?.phase)
      expect(phasen).toEqual(['offen', 'zu', 'backstube', 'unterwegs', 'danke'])
    }
  })
})
