import { describe, expect, it } from 'vitest'
import { qrPfad } from './qr'

describe('qrPfad', () => {
  it('zeichnet einen Code mit den drei Suchmustern in den Ecken', () => {
    const { d, groesse } = qrPfad('https://kornblume.semmelpost.at')
    expect(groesse).toBeGreaterThanOrEqual(21)
    expect((groesse - 17) % 4).toBe(0)
    // Die Ecken oben links, oben rechts und unten links sind immer dunkel.
    for (const ecke of ['M0 0h', `M${groesse - 1} 0h`, `M0 ${groesse - 1}h`]) expect(d).toContain(ecke)
  })
})
