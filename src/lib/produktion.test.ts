import { describe, expect, it } from 'vitest'
import { pruefeAbo } from '../services/abos'
import { pruefeBestellung } from '../services/pruefeBestellung'
import { STANDARD_EINSTELLUNGEN } from '../shared/neueBaeckerei'
import type { Einstellungen } from '../shared/typen'
import { lieferscheinBestellungen, produktion } from './produktion'

// 2026-11-28 ist ein Samstag; der Zettel liefert am Wochenende, Bestellschluss ist am Vortag um 18 Uhr.
const e = { ...STANDARD_EINSTELLUNGEN, liefertage: [6, 0] as (0 | 6)[], geschlossen: [] }
const SAMSTAG = new Date(2026, 10, 28)
const VORHER = new Date(2026, 10, 27, 12)
const NACHHER = new Date(2026, 10, 27, 18)
const ORDNUNG = ['semmel', 'weckerl', 'brot']
const pos = (korb: Record<string, number>) => Object.entries(korb).map(([id, menge]) => ({ id, name: id, preis: 1, menge }))
const b = (zeit: string, korb: Record<string, number>, mehr: Record<string, unknown> = {}) =>
  pruefeBestellung(`b-${Math.random()}`, { liefertag: '2026-11-28', status: 'neu', zeit, bestellschluss: '2026-11-27T18:00', positionen: pos(korb), ...mehr })
const hotel = { firmaId: 'f1', firmaName: 'Hotel Probe', firmaOrtName: 'Küche' }
const abo = (mehr: Record<string, unknown> = {}) => pruefeAbo('a1', { status: 'aktiv', wochentag: 6, zeit: '7:00', letzterTag: '', positionen: pos({ semmel: 3 }), ...mehr })

describe('Produktion', () => {
  it('teilt nach Haushalten, Firmen und erwarteten Abos auf, in der Reihenfolge des Sortiments', () => {
    const p = produktion(SAMSTAG, VORHER, e, [b('7:00', { brot: 1, semmel: 4 }), b('5:30', { semmel: 100, altes: 2 }, hotel), b('7:00', { semmel: 50 }, { status: 'storniert' })], [abo()], ORDNUNG)
    expect(p.zeilen).toEqual([
      { id: 'semmel', name: 'semmel', haushalte: 4, firmen: 100, abos: 3, menge: 107 },
      { id: 'brot', name: 'brot', haushalte: 1, firmen: 0, abos: 0, menge: 1 },
      { id: 'altes', name: 'altes', haushalte: 0, firmen: 2, abos: 0, menge: 2 },
    ])
    expect(p.summe).toEqual({ haushalte: 5, firmen: 102, abos: 3, menge: 110 })
  })
  it('sagt je Lieferzeit, was fertig sein muss – zusammen ergibt das die Backmenge', () => {
    const p = produktion(SAMSTAG, VORHER, e, [b('10:00', { brot: 1 }), b('7:00', { weckerl: 2, semmel: 4 }), b('7:00', { semmel: 1 }), b('5:30', { semmel: 100 }, hotel)], [abo()], ORDNUNG)
    expect(p.fertig.map((f) => [f.zeit, f.gebaeck.map((g) => `${g.menge} ${g.id}`)])).toEqual([
      ['5:30', ['100 semmel']], ['7:00', ['8 semmel', '2 weckerl']], ['10:00', ['1 brot']],
    ])
    expect(p.fertig.flatMap((f) => f.gebaeck).reduce((s, g) => s + g.menge, 0)).toBe(p.summe.menge)
  })
  it('zählt ein Abo nicht doppelt, nicht nach dem Bestellschluss und nicht an geschlossenen Tagen', () => {
    const abos = (jetzt: Date, einst: Einstellungen = e, liste = [b('7:00', { semmel: 1 })]) => produktion(SAMSTAG, jetzt, einst, liste, [abo()], ORDNUNG).summe.abos
    expect(abos(VORHER)).toBe(3)
    expect(abos(VORHER, e, [b('7:00', { semmel: 3 }, { aboId: 'a1' })])).toBe(0)
    expect(abos(NACHHER)).toBe(0)
    expect(abos(VORHER, { ...e, geschlossen: [{ von: '2026-11-28', bis: '2026-11-28' }] })).toBe(0)
  })
  it('weiß, bis wann sich noch etwas ändern kann: auch nach dem Bestellschluss einer Firma', () => {
    const spaet = { ...hotel, bestellschluss: '2026-11-27T20:00' }
    expect(produktion(SAMSTAG, VORHER, e, [], [], ORDNUNG).offenBis).toEqual(new Date(2026, 10, 27, 18))
    expect(produktion(SAMSTAG, NACHHER, e, [b('5:30', { semmel: 1 }, spaet)], [], ORDNUNG).offenBis).toEqual(new Date(2026, 10, 27, 20))
    expect(produktion(SAMSTAG, NACHHER, e, [b('5:30', { semmel: 1 }, { ...spaet, status: 'gepackt' })], [], ORDNUNG).offenBis).toBeNull()
    // Montag ist kein Liefertag des Zettels: Dann zählt nur die Firma.
    expect(produktion(new Date(2026, 10, 30), VORHER, e, [b('5:30', { semmel: 1 }, { ...hotel, liefertag: '2026-11-30', bestellschluss: '2026-11-29T12:00' })], [], ORDNUNG).offenBis).toEqual(new Date(2026, 10, 29, 12))
  })
  it('Lieferscheine gibt es nur für Firmen und nicht für Storniertes', () => {
    const liste = [b('7:00', { semmel: 1 }), b('5:30', { semmel: 1 }, hotel), b('5:30', { semmel: 1 }, { ...hotel, status: 'storniert' })]
    expect(lieferscheinBestellungen(liste).map((x) => x.firma)).toEqual([{ id: 'f1', name: 'Hotel Probe', ort: 'Küche' }])
  })
})
