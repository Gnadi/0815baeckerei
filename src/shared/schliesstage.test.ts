import { describe, expect, it } from 'vitest'
import { bereinigeEinstellungen, bereinigeSchliesszeiten } from './bereinigen'
import { feiertagAm, feiertage, kommendeFeiertage, ostersonntag } from './feiertage'
import { istGeschlossen, istLiefertag, kommendeSchliesszeiten, naechsteLiefertage, tagesStand } from './liefertage'
import { pruefeEinstellungen } from './pruefen'
import { STANDARD_EINSTELLUNGEN } from './neueBaeckerei'
import type { Einstellungen } from './typen'
import { tagSchluessel } from './zeit'

// Wochenende, Bestellschluss am Vortag 18:00. 2026-11-28 ist ein Samstag.
const E: Einstellungen = { ...STANDARD_EINSTELLUNGEN, liefertage: [6, 0], geschlossen: [] }
const tage = (l: Date[]) => l.map(tagSchluessel)

describe('Schließzeiten', () => {
  it('ein geschlossener Tag ist kein Liefertag', () => {
    const e = { ...E, geschlossen: [{ von: '2026-11-29', bis: '2026-11-29' }] }
    expect(istGeschlossen(new Date(2026, 10, 29), e)).toBe(true)
    expect(istLiefertag(new Date(2026, 10, 29), e)).toBe(false)
    expect(istLiefertag(new Date(2026, 10, 28), e)).toBe(true)
  })
  it('der Zettel überspringt geschlossene Tage, auch über mehrere Wochen', () => {
    const e = { ...E, geschlossen: [{ von: '2026-11-29', bis: '2026-12-06' }] }
    expect(tage(naechsteLiefertage(new Date(2026, 10, 27, 12), e))).toEqual(['2026-11-28', '2026-12-12', '2026-12-13', '2026-12-19'])
  })
  it('tagesStand schaut am geschlossenen Tag schon auf den nächsten', () => {
    const e = { ...E, geschlossen: [{ von: '2026-11-28', bis: '2026-11-28' }] }
    const s = tagesStand(new Date(2026, 10, 28, 7), e)
    expect(tagSchluessel(s!.liefertag)).toBe('2026-11-29')
    expect(s!.phase).toBe('offen')
  })
  it('kommende Schließzeiten: vergangene fallen weg', () => {
    const e = { ...E, geschlossen: [{ von: '2026-11-01', bis: '2026-11-02' }, { von: '2026-11-27', bis: '2026-11-29' }, { von: '2026-12-24', bis: '2026-12-26' }] }
    expect(kommendeSchliesszeiten(new Date(2026, 10, 28), e).map((z) => z.von)).toEqual(['2026-11-27', '2026-12-24'])
  })
})

describe('Schließzeiten prüfen und bereinigen', () => {
  it('bereinigt: nur gültige Tage, von nicht nach bis, sortiert', () => {
    expect(bereinigeSchliesszeiten([
      { von: '2026-12-24', bis: '2026-12-26' }, { von: '2026-12-31', bis: '2026-12-30' }, { von: '2026-02-30', bis: '2026-03-01' },
      'Unsinn', { von: '2026-11-30', bis: '2026-11-30', extra: 1 },
    ])).toEqual([{ von: '2026-11-30', bis: '2026-11-30' }, { von: '2026-12-24', bis: '2026-12-26' }])
    expect(bereinigeSchliesszeiten(undefined)).toEqual([])
  })
  it('ältere Einstellungen ohne Feld bekommen eine leere Liste', () => {
    const { geschlossen: _g, ...alt } = E
    expect(bereinigeEinstellungen(alt).geschlossen).toEqual([])
  })
  it('die Verwaltung lehnt verdrehte oder zu viele Zeiträume ab', () => {
    expect(pruefeEinstellungen({ ...E, geschlossen: [{ von: '2026-12-24', bis: '2026-12-26' }] })).toBeNull()
    expect(pruefeEinstellungen({ ...E, geschlossen: [{ von: '2026-12-26', bis: '2026-12-24' }] })).toBe('geschlossen')
    expect(pruefeEinstellungen({ ...E, geschlossen: Array.from({ length: 51 }, () => ({ von: '2026-12-24', bis: '2026-12-24' })) })).toBe('geschlossen')
  })
})

describe('Feiertage in Österreich', () => {
  it('Ostern stimmt', () => {
    expect(tagSchluessel(ostersonntag(2026))).toBe('2026-04-05')
    expect(tagSchluessel(ostersonntag(2027))).toBe('2027-03-28')
  })
  it('13 Feiertage, die beweglichen richtig', () => {
    const f = feiertage(2026)
    expect(f).toHaveLength(13)
    expect(f.find((x) => x.name === 'ostermontag')?.tag).toBe('2026-04-06')
    expect(f.find((x) => x.name === 'himmelfahrt')?.tag).toBe('2026-05-14')
    expect(f.find((x) => x.name === 'pfingstmontag')?.tag).toBe('2026-05-25')
    expect(f.find((x) => x.name === 'fronleichnam')?.tag).toBe('2026-06-04')
  })
  it('die nächsten zwölf Monate gehen über den Jahreswechsel', () => {
    const k = kommendeFeiertage(new Date(2026, 10, 28))
    expect(k[0]).toEqual({ tag: '2026-12-08', name: 'mariaEmpfaengnis' })
    expect(k.at(-1)).toEqual({ tag: '2027-11-01', name: 'allerheiligen' })
    expect(feiertagAm('2026-12-25')).toBe('christtag')
    expect(feiertagAm('2026-12-27')).toBeNull()
  })
})
