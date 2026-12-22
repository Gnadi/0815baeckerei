import { describe, expect, it } from 'vitest'
import { DEMO_BAECKEREI } from '../demo/demoBaeckerei'
import { pruefeNeueBaeckerei } from './neueBaeckerei'
import { bestellschluss, eintragbareTage, naechsteLiefertage, tagesStand } from './liefertage'
import { ausWandText, tagSchluessel, wandText, wandzeit } from './zeit'
import { bestellnummer, summen } from './preise'
import { istReserviert, istSlug, slugAus } from './subdomain'
import type { Einstellungen } from './typen'

const ymd = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`

// Wochenende, Bestellschluss am Vortag 18:00, Backstube ab 3:00, Lieferung 6:30–9:00
const WOCHENENDE: Einstellungen = {
  liefertage: [6, 0],
  bestellschluss: { tageVorher: 1, uhrzeit: '18:00' },
  backbeginn: '3:00',
  zeitfenster: ['6:30', '7:00', '7:30', '8:00', '8:30'],
  fensterMinuten: 30,
  liefergebuehr: 2,
  gratisAb: 15,
  kapazitaet: 40,
  kartenzahlung: true,
  liefergebiet: { plz: ['4020'], strassen: [] },
  vorausTage: 4,
  geschlossen: [],
}

// 2026-11-27 ist ein Freitag, 28. Samstag, 29. Sonntag
describe('naechsteLiefertage', () => {
  it('Freitag vor 18:00: Samstag ist noch bestellbar', () => {
    expect(naechsteLiefertage(new Date(2026, 10, 27, 17, 59), WOCHENENDE).map(ymd)).toEqual(['2026-11-28', '2026-11-29', '2026-12-5', '2026-12-6'])
  })
  it('Freitag ab 18:00: erst wieder Sonntag', () => {
    expect(naechsteLiefertage(new Date(2026, 10, 27, 18, 0), WOCHENENDE).map(ymd)[0]).toBe('2026-11-29')
  })
  it('ohne Liefertage gibt es keine Termine', () => {
    expect(naechsteLiefertage(new Date(2026, 10, 27), { ...WOCHENENDE, liefertage: [] })).toEqual([])
  })
  it('Bestellschluss am selben Tag früh morgens', () => {
    const e = { ...WOCHENENDE, bestellschluss: { tageVorher: 0, uhrzeit: '5:00' } }
    expect(bestellschluss(new Date(2026, 10, 28), e).getHours()).toBe(5)
    expect(ymd(naechsteLiefertage(new Date(2026, 10, 28, 4, 59), e)[0])).toBe('2026-11-28')
  })
})

describe('tagesStand', () => {
  const phase = (d: Date) => tagesStand(d, WOCHENENDE)?.phase
  it('folgt dem Ablauf rund um einen Liefertag', () => {
    expect(phase(new Date(2026, 10, 26, 12))).toBe('offen')
    expect(phase(new Date(2026, 10, 27, 20))).toBe('zu')
    expect(phase(new Date(2026, 10, 28, 4))).toBe('backstube')
    expect(phase(new Date(2026, 10, 28, 7, 15))).toBe('unterwegs')
    expect(phase(new Date(2026, 10, 28, 10))).toBe('danke')
  })
  it('Samstagnachmittag: es geht schon um Sonntag', () => {
    const s = tagesStand(new Date(2026, 10, 28, 15), WOCHENENDE)
    expect(s?.phase).toBe('offen')
    expect(ymd(s!.liefertag)).toBe('2026-11-29')
  })
  it('Samstag 19:00: Sonntag ist zu', () => {
    expect(phase(new Date(2026, 10, 28, 19))).toBe('zu')
  })
})

describe('summen', () => {
  const p = DEMO_BAECKEREI.produkte
  it('Liefergebühr unter dem Gratis-Betrag', () => {
    expect(summen({ semmel: 4 }, p, WOCHENENDE)).toEqual({ zwischensumme: 2.4, lieferung: 2, gesamt: 4.4, stueck: 4 })
  })
  it('gratis ab dem Betrag', () => {
    expect(summen({ bauernbrot: 2, linzer: 2 }, p, WOCHENENDE).lieferung).toBe(0)
  })
  it('ohne Gratis-Grenze kostet die Zustellung immer', () => {
    expect(summen({ bauernbrot: 10 }, p, { ...WOCHENENDE, gratisAb: null }).lieferung).toBe(2)
  })
  it('ignoriert Unbekanntes, Bruchteile und negative Mengen', () => {
    expect(summen({ gibtsnicht: 3, semmel: -2, dinkel: 1.5 }, p, WOCHENENDE).gesamt).toBe(0)
  })
})

describe('bestellnummer', () => {
  it('hat das Format ABC-DEF ohne verwechselbare Zeichen', () => {
    expect(bestellnummer()).toMatch(/^[A-HJ-NP-Z2-9]{3}-[A-HJ-NP-Z2-9]{3}$/)
  })
})

describe('subdomain', () => {
  it('macht aus einem Namen eine Adresse', () => {
    expect(slugAus('Bäckerei Müller & Söhne')).toBe('baeckerei-mueller-soehne')
    expect(slugAus('  Café Crème ')).toBe('cafe-creme')
  })
  it('prüft das Format', () => {
    expect(istSlug('huber')).toBe(true)
    expect(istSlug('-huber')).toBe(false)
    expect(istSlug('h')).toBe(false)
    expect(istSlug('Huber')).toBe(false)
  })
  it('sperrt Adressen des Dienstes', () => {
    expect(istReserviert('login')).toBe(true)
    expect(istReserviert('huber')).toBe(false)
  })
})

describe('pruefeNeueBaeckerei', () => {
  const gut = { name: ' Backstube Kornblume ', ort: 'Linz', slug: 'kornblume', sprache: 'de' }
  it('nimmt gültige Angaben und schneidet Leerzeichen ab', () => {
    expect(pruefeNeueBaeckerei(gut)).toEqual({ ok: true, wert: { name: 'Backstube Kornblume', ort: 'Linz', slug: 'kornblume', sprache: 'de' } })
  })
  it('lehnt Ungültiges mit Grund ab', () => {
    expect(pruefeNeueBaeckerei({ ...gut, name: 'K' })).toEqual({ ok: false, grund: 'name-ungueltig' })
    expect(pruefeNeueBaeckerei({ ...gut, slug: 'Korn Blume' })).toEqual({ ok: false, grund: 'adresse-ungueltig' })
    expect(pruefeNeueBaeckerei({ ...gut, slug: 'login' })).toEqual({ ok: false, grund: 'adresse-reserviert' })
    expect(pruefeNeueBaeckerei({ ...gut, sprache: 'fr' })).toEqual({ ok: false, grund: 'sprache-ungueltig' })
    expect(pruefeNeueBaeckerei(null)).toEqual({ ok: false, grund: 'name-ungueltig' })
  })
})

// Zeitumstellung in Wien: 25.10.2026 (3:00 → 2:00) und 28.3.2027 (2:00 → 3:00). Gerechnet wird mit der Wanduhr
// (wandzeit), wie in den Functions; jetzt ist ein echter Zeitpunkt in UTC. Die CI läuft das zusätzlich mit
// TZ=Europe/Vienna, wie im Browser der Kundschaft.
describe('Zeitumstellung', () => {
  const wand = (iso: string) => wandzeit(new Date(iso))
  it('Bestellschluss Samstag 18:00 vor dem Sonntag der Umstellung im Herbst', () => {
    // Samstag, 24.10., gilt noch Sommerzeit: 18:00 in Wien ist 16:00 UTC.
    expect(tagSchluessel(naechsteLiefertage(wand('2026-10-24T15:59:00Z'), WOCHENENDE)[0])).toBe('2026-10-25')
    expect(tagSchluessel(naechsteLiefertage(wand('2026-10-24T16:00:00Z'), WOCHENENDE)[0])).toBe('2026-10-31')
  })
  it('Bestellschluss Samstag 18:00 vor dem Sonntag der Umstellung im Frühjahr', () => {
    // Samstag, 27.3., gilt noch Winterzeit: 18:00 in Wien ist 17:00 UTC.
    expect(tagSchluessel(naechsteLiefertage(wand('2027-03-27T16:59:00Z'), WOCHENENDE)[0])).toBe('2027-03-28')
    expect(tagSchluessel(naechsteLiefertage(wand('2027-03-27T17:00:00Z'), WOCHENENDE)[0])).toBe('2027-04-03')
  })
  it('Eintragen bis zum Backbeginn, auch in der Nacht, in der es 2:30 nicht gibt', () => {
    const e = { ...WOCHENENDE, backbeginn: '2:30' }
    // 1:59 Winterzeit: die Backstube hat noch nicht begonnen.
    expect(tagSchluessel(eintragbareTage(wand('2027-03-28T00:59:00Z'), e)[0])).toBe('2027-03-28')
    // 3:31 Sommerzeit: vorbei, egal ob 2:30 als 2:30 oder (im Browser in Wien) als 3:30 gelesen wird.
    expect(tagSchluessel(eintragbareTage(wand('2027-03-28T01:31:00Z'), e)[0])).toBe('2027-04-03')
  })
  it('die Herbstnacht hat eine Stunde mehr, der Liefertag bleibt derselbe', () => {
    expect(tagSchluessel(wand('2026-10-25T00:30:00Z'))).toBe('2026-10-25')
    expect(tagSchluessel(wand('2026-10-25T01:30:00Z'))).toBe('2026-10-25')
    expect(wand('2026-10-25T00:30:00Z').getHours()).toBe(2)
    expect(wand('2026-10-25T01:30:00Z').getHours()).toBe(2)
  })
})

describe('wandText', () => {
  it('schreibt und liest denselben Zeitpunkt der Wanduhr', () => {
    const d = new Date(2026, 10, 28, 6, 5)
    expect(wandText(d)).toBe('2026-11-28T06:05')
    expect(ausWandText(wandText(d))?.getTime()).toBe(d.getTime())
    for (const s of ['', '2026-11-28', '2026-02-30T06:00', '2026-11-28 06:00', 42]) expect(ausWandText(s)).toBeNull()
  })
})
