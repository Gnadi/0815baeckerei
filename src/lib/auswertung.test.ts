import { describe, expect, it } from 'vitest'
import { pruefeAbo } from '../services/abos'
import { pruefeBestellung } from '../services/pruefeBestellung'
import { STANDARD_EINSTELLUNGEN } from '../shared/neueBaeckerei'
import {
  abErsterBestellung, eimerListe, eimerVon, fensterFuer, haushalt, jeFirma, kennzahlen, liefertageIn, ohneFirmen, planung, produkte, produktVerlauf,
  verlauf, veraenderung, wochentage, zaehle,
} from './auswertung'

// 2026-11-28 ist ein Samstag, 2026-11-29 ein Sonntag.
const b = (liefertag: string, mehr: Record<string, unknown> = {}) => pruefeBestellung(`b-${Math.random()}`, {
  liefertag, status: 'neu', gesamt: 5, zeit: '7:00', zahlung: 'bar',
  kunde: { name: 'Anna', email: 'anna@x.at', telefon: '' }, adresse: { strasse: 'Gasse', hausnummer: '1', stock: '', plz: '4020' },
  positionen: [{ id: 'semmel', name: 'Semmel', preis: 0.5, menge: 4 }, { id: 'brot', name: 'Brot', preis: 3, menge: 1 }],
  ...mehr,
})

describe('Zeiträume', () => {
  it('4 Wochen: die vier vollen Wochen vor der laufenden, davor gleich lang', () => {
    // Montag, 30.11.: die laufende Woche zählt noch nicht.
    const erwartet = { jetzt: { von: '2026-11-02', bis: '2026-11-29' }, davor: { von: '2026-10-05', bis: '2026-11-01' }, eimer: 'woche' }
    expect(fensterFuer('4w', new Date(2026, 10, 30))).toEqual(erwartet)
    expect(fensterFuer('4w', new Date(2026, 11, 6))).toEqual(erwartet)
  })
  it('12 Monate: die zwölf vollen Monate vor dem laufenden, Säulen je Monat', () => {
    const f = fensterFuer('12m', new Date(2026, 10, 30))
    expect(f.jetzt).toEqual({ von: '2025-11-01', bis: '2026-10-31' })
    expect(f.davor).toEqual({ von: '2024-11-01', bis: '2025-10-31' })
    expect(eimerListe(f.jetzt, 'monat')).toHaveLength(12)
  })
  it('Schnitte zählen erst ab der ersten Bestellung', () => {
    const s = { von: '2026-11-01', bis: '2026-11-30' }
    expect(abErsterBestellung(s, [b('2026-11-20'), b('2026-11-14'), b('2026-10-01')])).toEqual({ von: '2026-11-14', bis: '2026-11-30' })
    expect(abErsterBestellung(s, [])).toEqual(s)
  })
  it('Eimer: Montag der Woche oder der Monat; leere Wochen fehlen nicht', () => {
    expect(eimerVon('2026-11-29', 'woche')).toBe('2026-11-23')
    expect(eimerVon('2026-11-23', 'woche')).toBe('2026-11-23')
    expect(eimerVon('2026-11-29', 'monat')).toBe('2026-11')
    expect(eimerListe({ von: '2026-11-02', bis: '2026-11-29' }, 'woche')).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'])
  })
  it('Liefertage der Spanne ohne Schließtage', () => {
    const e = { liefertage: [6, 0] as (0 | 6)[], geschlossen: [{ von: '2026-11-29', bis: '2026-11-29' }] }
    expect(liefertageIn({ von: '2026-11-21', bis: '2026-11-29' }, e)).toEqual(['2026-11-21', '2026-11-22', '2026-11-28'])
  })
})

describe('Kennzahlen', () => {
  it('ohne Stornos; Stammkundschaft sind Haushalte mit mehr als einer Bestellung', () => {
    const liste = [
      b('2026-11-28'), b('2026-11-29'),
      b('2026-11-28', { kunde: { name: 'Bert', email: '', telefon: '' }, gesamt: 10 }),
      b('2026-11-29', { status: 'storniert', storniertVon: 'kunde' }),
    ]
    expect(kennzahlen(liste)).toEqual({
      umsatz: 20, bestellungen: 3, stueck: 15, schnitt: 6.67, haushalte: 2, stammAnteil: 2 / 3, storniert: 1, stornoQuote: 0.25,
    })
    expect(kennzahlen([])).toMatchObject({ umsatz: 0, schnitt: 0, stammAnteil: 0, stornoQuote: 0 })
  })
  it('Veränderung: ohne Vorperiode keine Prozentzahl', () => {
    expect(veraenderung(12, 10)).toBeCloseTo(0.2)
    expect(veraenderung(12, 0)).toBeNull()
  })
  it('Haushalt: E-Mail ohne Groß- und Kleinschreibung, sonst Name und Adresse', () => {
    expect(haushalt(b('2026-11-28', { kunde: { name: 'A', email: ' Anna@X.at ', telefon: '' } }))).toBe(haushalt(b('2026-11-28')))
    const ohne = (name: string) => haushalt(b('2026-11-28', { kunde: { name, email: '', telefon: '' } }))
    expect(ohne('Frau  Huber')).toBe(ohne('frau huber'))
    expect(ohne('Frau Huber')).not.toBe(ohne('Herr Huber'))
  })
})

describe('Verlauf und Gebäck', () => {
  const liste = [b('2026-11-21', { abo: true }), b('2026-11-28'), b('2026-11-29', { abo: true }), b('2026-11-29', { status: 'storniert' })]
  it('Verlauf je Woche, Abo und Einzel getrennt', () => {
    const v = verlauf(liste, ['2026-11-16', '2026-11-23'], 'woche')
    expect(v[0]).toMatchObject({ eimer: '2026-11-16', bestellungen: { abo: 1, einzel: 0 }, umsatz: { abo: 5, einzel: 0 } })
    expect(v[1]).toMatchObject({ eimer: '2026-11-23', bestellungen: { abo: 1, einzel: 1 }, stueck: { abo: 5, einzel: 5 }, haushalte: 1 })
  })
  it('Gebäck nach Stück, mit Schnitt je Liefertag', () => {
    expect(produkte(liste, 3)).toEqual([
      { id: 'semmel', name: 'Semmel', stueck: 12, umsatz: 6, jeLiefertag: 4 },
      { id: 'brot', name: 'Brot', stueck: 3, umsatz: 9, jeLiefertag: 1 },
    ])
    expect(produktVerlauf(liste, 'brot', ['2026-11-16', '2026-11-23'], 'woche')).toEqual([1, 2])
  })
  it('Wochentage, Montag zuerst; nur ein Gebäck zählt nur Bestellungen mit ihm', () => {
    const tage = ['2026-11-21', '2026-11-22', '2026-11-28', '2026-11-29']
    expect(wochentage(liste, tage)).toEqual([
      { wochentag: 6, tage: 2, sackerl: 2, stueck: 10, sackerlSchnitt: 1, stueckSchnitt: 5 },
      { wochentag: 0, tage: 2, sackerl: 1, stueck: 5, sackerlSchnitt: 0.5, stueckSchnitt: 2.5 },
    ])
    expect(wochentage([b('2026-11-28', { positionen: [{ id: 'x', name: 'X', preis: 1, menge: 1 }] })], tage, 'brot')
      .every((w) => w.sackerl === 0)).toBe(true)
  })
  it('zählt nach Merkmal, häufigstes zuerst', () => {
    expect(zaehle(liste, (x) => x.adresse.plz)).toEqual([{ name: '4020', anzahl: 3 }])
  })
})

describe('Planung', () => {
  const e = { ...STANDARD_EINSTELLUNGEN, liefertage: [6, 0] as (0 | 6)[], kapazitaet: 30, geschlossen: [{ von: '2026-12-06', bis: '2026-12-06' }] }
  const abo = (id: string, mehr: Record<string, unknown> = {}) =>
    pruefeAbo(id, { wochentag: 6, status: 'aktiv', positionen: [{ id: 'semmel', name: 'Semmel', menge: 6 }], ...mehr })

  it('ein Abo, das den Tag schon erledigt hat (ausgefallen), zählt nicht mehr', () => {
    const plan = planung(new Date(2026, 10, 27), e, [], [abo('a1', { letzterTag: '2026-11-28', letzterAusfall: '2026-11-28' }), abo('a2')], 3)
    expect(plan[0].ausAbos.sackerl).toBe(1)
    expect(plan[2].ausAbos.sackerl).toBe(2)
  })

  it('bestellt plus noch zu erwartende Abos; ein Abo mit Bestellung zählt nicht doppelt', () => {
    const plan = planung(new Date(2026, 10, 27), e, [b('2026-11-28', { abo: true, aboId: 'a1' }), b('2026-11-28')], [abo('a1'), abo('a2')], 3)
    expect(plan.map((p) => p.tag)).toEqual(['2026-11-28', '2026-11-29', '2026-12-05'])
    expect(plan[0]).toMatchObject({ sackerl: 2, stueck: 10, ausAbos: { sackerl: 1, stueck: 6 }, kapazitaet: 30 })
    expect(plan[0].gebaeck).toEqual([{ id: 'semmel', name: 'Semmel', menge: 14 }, { id: 'brot', name: 'Brot', menge: 2 }])
    expect(plan[2].ausAbos).toEqual({ sackerl: 2, stueck: 12 })
  })
  it('pausierte Abos erst nach der Pause, geschlossene Tage ohne Abos', () => {
    const plan = planung(new Date(2026, 10, 27), e, [], [abo('p', { status: 'pausiert', pausiertBis: '2026-11-28' }), abo('s', { wochentag: 0 })], 5)
    expect(plan.find((p) => p.tag === '2026-11-28')?.ausAbos.sackerl).toBe(0)
    expect(plan.find((p) => p.tag === '2026-12-05')?.ausAbos.sackerl).toBe(1)
    const zu = plan.find((p) => p.tag === '2026-12-06')!
    expect(zu).toMatchObject({ geschlossen: true, ausAbos: { sackerl: 0, stueck: 0 } })
  })
})

describe('Firmen', () => {
  const hotel = (tag: string, mehr: Record<string, unknown> = {}) => b(tag, {
    firmaId: 'f1', firmaName: 'Hotel Probe', zahlung: 'rechnung', gesamt: 50, lieferhinweis: 'hinten', hinweis: 'Brunch',
    positionen: [{ id: 'semmel', name: 'Semmel', preis: 0.5, menge: 100 }], ...mehr,
  })
  it('zählen nicht bei den Haushalten und stehen für sich', () => {
    const alle = [b('2026-11-28'), hotel('2026-11-28'), hotel('2026-11-30', { firmaName: 'Hotel Neu' }), hotel('2026-11-29', { status: 'storniert' })]
    expect(kennzahlen(ohneFirmen(alle))).toMatchObject({ bestellungen: 1, stueck: 5, umsatz: 5 })
    expect(jeFirma(alle)).toEqual([{ id: 'f1', name: 'Hotel Neu', bestellungen: 2, stueck: 200, umsatz: 100 }])
  })
  it('Zahlart und beide Hinweise kommen in der Bestellliste an', () => {
    expect(hotel('2026-11-28')).toMatchObject({ zahlung: 'rechnung', hinweis: 'hinten · Brunch', firma: { id: 'f1' } })
  })
  it('Planung: in der Backmenge dabei, bei den Plätzen nicht, und Tage nur mit Firmen fehlen nicht', () => {
    // Der Zettel liefert nur am Wochenende; der Montag kommt durch das Hotel dazu.
    const e = { ...STANDARD_EINSTELLUNGEN, liefertage: [6, 0] as (0 | 6)[], geschlossen: [] }
    const plan = planung(new Date(2026, 10, 28), e, [b('2026-11-28'), hotel('2026-11-28'), hotel('2026-11-30')], [], 3)
    expect(plan.map((p) => [p.tag, p.nurFirmen, p.sackerl, p.stueck, p.firmen])).toEqual([
      ['2026-11-28', false, 1, 5, { bestellungen: 1, stueck: 100 }],
      ['2026-11-29', false, 0, 0, { bestellungen: 0, stueck: 0 }],
      ['2026-11-30', true, 0, 0, { bestellungen: 1, stueck: 100 }],
    ])
    expect(plan[0].gebaeck[0]).toEqual({ id: 'semmel', name: 'Semmel', menge: 104 })
  })
})
