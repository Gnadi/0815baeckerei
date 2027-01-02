import { describe, expect, it } from 'vitest'
import { bereinigeFirma, firmenTage, lieferName, pruefeFirma, pruefeFirmenBestellung } from './firma'
import type { Einstellungen } from './typen'
import { tagSchluessel } from './zeit'

const ORT = { id: 'haus1', name: '', strasse: 'Hauptplatz', hausnummer: '5', stock: '', plz: '4020', zeit: '05:30', hinweis: '' }
const FIRMA = {
  name: 'Hotel Probe', uid: '', ansprechperson: 'Kim Probe', email: 'Kueche@Hotel.test', telefon: '', rechnungsadresse: '',
  orte: [ORT], preise: [{ produktId: 'semmel', preis: 0.45, hoechstens: 200 }], liefertage: [5, 1], bestellschluss: { tageVorher: 1, uhrzeit: '12:00' },
  sprache: 'de', aktiv: true,
}
const grund = (mehr: Record<string, unknown>) => { const e = pruefeFirma({ ...FIRMA, ...mehr }); return e.ok ? null : e.grund }

describe('pruefeFirma', () => {
  it('gibt die Angaben sauber zurück', () => {
    const e = pruefeFirma({ ...FIRMA, name: '  Hotel Probe ', baeckereiId: 'fremd', zugangHash: 'x' })
    expect(e).toEqual({ ok: true, wert: { ...FIRMA, email: 'kueche@hotel.test', liefertage: [1, 5], orte: [{ ...ORT, zeit: '5:30' }] } })
  })
  it('sagt, was nicht passt', () => {
    expect(grund({ name: 'H' })).toBe('firma-name')
    expect(grund({ email: 'keine' })).toBe('firma-email')
    expect(grund({ rechnungsadresse: 'x'.repeat(301) })).toBe('firma-angaben')
    expect(grund({ orte: [] })).toBe('firma-orte')
    expect(grund({ orte: [{ ...ORT, plz: '' }] })).toBe('firma-ort')
    expect(grund({ orte: [{ ...ORT, zeit: '25:00' }] })).toBe('firma-zeit')
    expect(grund({ preise: [] })).toBe('firma-preise')
    expect(grund({ preise: [{ produktId: 'semmel', preis: -1, hoechstens: null }] })).toBe('firma-preise')
    expect(grund({ preise: [FIRMA.preise[0], FIRMA.preise[0]] })).toBe('firma-preise')
    expect(grund({ liefertage: [1, 1] })).toBe('firma-tage')
    expect(grund({ bestellschluss: { tageVorher: 8, uhrzeit: '12:00' } })).toBe('firma-schluss')
  })
  it('mehrere Orte brauchen verschiedene Namen', () => {
    const zwei = (a: string, b: string) => [{ ...ORT, name: a }, { ...ORT, id: 'haus2', name: b }]
    expect(grund({ orte: zwei('Küche', '') })).toBe('firma-ortname')
    expect(grund({ orte: zwei('Küche', 'küche') })).toBe('firma-ortname')
    expect(grund({ orte: zwei('Küche', 'Bar') })).toBeNull()
    expect(grund({ orte: [{ ...ORT, name: 'a' }, { ...ORT, name: 'b' }] })).toBe('firma-ort')
  })
  it('am selben Tag bestellen nur, solange noch nirgends geliefert wird', () => {
    expect(grund({ bestellschluss: { tageVorher: 0, uhrzeit: '5:00' } })).toBeNull()
    expect(grund({ bestellschluss: { tageVorher: 0, uhrzeit: '5:30' } })).toBe('firma-schluss')
  })
})

it('bereinigeFirma macht aus kaputten Daten etwas Anzeigbares', () => {
  expect(bereinigeFirma(null)).toMatchObject({ name: '', orte: [], preise: [], liefertage: [], aktiv: true })
  expect(bereinigeFirma({ ...FIRMA, preise: [{ produktId: 'a', preis: NaN }, FIRMA.preise[0]], orte: [null, ORT] })).toMatchObject({ preise: [FIRMA.preise[0]], orte: [{ id: 'haus1' }] })
})

it('firmenTage: eigene Liefertage und Bestellschluss, aber die Schließzeiten der Bäckerei', () => {
  const e = { liefertage: [6], bestellschluss: { tageVorher: 1, uhrzeit: '18:00' }, geschlossen: [{ von: '2026-12-04', bis: '2026-12-04' }] } as unknown as Einstellungen
  // Montag und Freitag, bis 12 Uhr am Vortag. Sonntag, 29. November, 11 Uhr: Montag geht noch.
  const f = { liefertage: [1, 5] as (1 | 5)[], bestellschluss: { tageVorher: 1, uhrzeit: '12:00' } }
  expect(firmenTage(new Date(2026, 10, 29, 11), e, f).slice(0, 3).map(tagSchluessel)).toEqual(['2026-11-30', '2026-12-07', '2026-12-11'])
  expect(tagSchluessel(firmenTage(new Date(2026, 10, 29, 12), e, f)[0])).toBe('2026-12-07')
})

it('pruefeFirmenBestellung: große Mengen ja, leerer Korb heißt „doch nichts“', () => {
  const b = { ort: 'haus1', liefertag: '2026-11-30', korb: { semmel: 400 }, hinweis: ' bitte vorne ' }
  expect(pruefeFirmenBestellung(b)).toEqual({ ...b, hinweis: 'bitte vorne' })
  expect(pruefeFirmenBestellung({ ...b, korb: { semmel: 0 } })?.korb).toEqual({})
  expect(pruefeFirmenBestellung({ ...b, korb: { semmel: 2001 } })).toBeNull()
  expect(pruefeFirmenBestellung({ ...b, korb: { semmel: 1.5 } })).toBeNull()
  expect(pruefeFirmenBestellung({ ...b, ort: '../x' })).toBeNull()
})

it('lieferName nennt den Ort nur, wenn er einen Namen hat', () => {
  expect(lieferName('Hotel', '')).toBe('Hotel')
  expect(lieferName('Hotel', 'Bar')).toBe('Hotel – Bar')
})
