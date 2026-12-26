import { describe, expect, it } from 'vitest'
import { pruefeBenachrichtigung, pruefeStammdaten } from './pruefeBaeckerei'

// Firestore-Daten sind nicht getippt: Aus Kaputtem wird etwas, das die Verwaltung anzeigen kann.
describe('pruefeStammdaten', () => {
  it('übernimmt Texte und Sprache', () => {
    expect(pruefeStammdaten({ name: 'Kornblume', ort: 'Linz', sprache: 'en', gruss: 'Hallo', unterschrift: 'K', ueberUns: 'Seit 1950' }))
      .toEqual({ name: 'Kornblume', ort: 'Linz', sprache: 'en', gruss: 'Hallo', unterschrift: 'K', ueberUns: 'Seit 1950' })
  })
  it('macht aus Kaputtem leere Texte und Deutsch', () => {
    const leer = { name: '', ort: '', sprache: 'de', gruss: '', unterschrift: '', ueberUns: '' }
    for (const roh of [null, undefined, 42, 'text', []]) expect(pruefeStammdaten(roh)).toEqual(leer)
    expect(pruefeStammdaten({ name: 7, ort: null, sprache: 'fr', gruss: { a: 1 }, unterschrift: ['x'], ueberUns: true })).toEqual(leer)
  })
})

describe('pruefeBenachrichtigung', () => {
  it('nur ein echtes true schaltet die E-Mails ein', () => {
    expect(pruefeBenachrichtigung({ email: 'a@b.test', bestellungen: true })).toEqual({ email: 'a@b.test', bestellungen: true })
    expect(pruefeBenachrichtigung({ email: 'a@b.test', bestellungen: 'true' })).toEqual({ email: 'a@b.test', bestellungen: false })
    expect(pruefeBenachrichtigung(null)).toEqual({ email: '', bestellungen: false })
    expect(pruefeBenachrichtigung({ email: 3 })).toEqual({ email: '', bestellungen: false })
  })
})
