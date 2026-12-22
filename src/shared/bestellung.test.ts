import { describe, expect, it } from 'vitest'
import { pruefeBestellEingabe, trenneHausnummer } from './bestellung'
import { ausSchluessel, tagSchluessel, wandzeit } from './zeit'

describe('wandzeit', () => {
  it('zeigt die Wiener Uhrzeit, egal wo der Code läuft', () => {
    // 17:00 UTC ist im November 18:00 in Wien, im Juli 19:00
    const w = wandzeit(new Date(Date.UTC(2026, 10, 28, 17, 0)))
    expect([w.getDate(), w.getHours(), w.getMinutes()]).toEqual([28, 18, 0])
    expect(wandzeit(new Date(Date.UTC(2026, 6, 1, 17, 0))).getHours()).toBe(19)
  })
  it('wechselt um Mitternacht Wiener Zeit den Tag', () => {
    const w = wandzeit(new Date(Date.UTC(2026, 10, 28, 23, 30)))
    expect(tagSchluessel(w)).toBe('2026-11-29')
  })
})

describe('Tagesschlüssel', () => {
  it('hin und zurück', () => {
    expect(tagSchluessel(new Date(2026, 0, 5))).toBe('2026-01-05')
    expect(tagSchluessel(ausSchluessel('2026-11-29')!)).toBe('2026-11-29')
  })
  it('lehnt Unsinn ab', () => {
    for (const s of ['2026-02-30', '29.11.2026', '', 42]) expect(ausSchluessel(s)).toBeNull()
  })
})

describe('pruefeBestellEingabe', () => {
  const gut = {
    slug: 'kornblume', liefertag: '2026-11-29', sprache: 'de', korb: { semmel: 4, linzer: 0 },
    daten: { name: ' Anna ', email: 'anna@beispiel.at', telefon: '', strasse: 'Hauptstraße', hausnummer: '3', stock: '', plz: '4020', hinweis: '', zeit: '7:00', zahlung: 'bar', abo: false },
  }
  it('nimmt Gültiges, schneidet ab und lässt Nullmengen weg', () => {
    const e = pruefeBestellEingabe(gut)
    expect(e.ok).toBe(true)
    if (!e.ok) return
    expect(e.wert.daten.name).toBe('Anna')
    expect(e.wert.korb).toEqual({ semmel: 4 })
  })
  it('übernimmt keine unbekannten Felder wie eine Link-Quelle', () => {
    const e = pruefeBestellEingabe({ ...gut, quelle: 'flyer' })
    expect(e.ok).toBe(true)
    if (e.ok) expect(e.wert).not.toHaveProperty('quelle')
  })
  it('nimmt eine Anfrage-ID für Wiederholungen nur in gültiger Form', () => {
    const mit = pruefeBestellEingabe({ ...gut, anfrage: 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6' })
    expect(mit.ok && mit.wert.anfrage).toBe('a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6')
    for (const anfrage of ['', 'zu kurz', 'x'.repeat(200), 42, '../bestellungen/x']) {
      expect(pruefeBestellEingabe({ ...gut, anfrage }), String(anfrage)).toEqual({ ok: false, grund: 'eingabe-ungueltig' })
    }
    const ohne = pruefeBestellEingabe(gut)
    expect(ohne.ok && 'anfrage' in ohne.wert).toBe(false)
  })
  it('lehnt negative Mengen und Liefertage ohne Text ab', () => {
    // Ob ein Text ein gültiger, bestellbarer Tag ist, prüft bestelle gegen die Seite (tests/emulator/bestellung.test.ts).
    expect(pruefeBestellEingabe({ ...gut, korb: { semmel: -1 } })).toEqual({ ok: false, grund: 'eingabe-ungueltig' })
    expect(pruefeBestellEingabe({ ...gut, liefertag: 20261129 })).toEqual({ ok: false, grund: 'eingabe-ungueltig' })
  })
  it('lehnt Kaputtes ab', () => {
    expect(pruefeBestellEingabe({ ...gut, korb: {} })).toEqual({ ok: false, grund: 'korb-leer' })
    expect(pruefeBestellEingabe({ ...gut, korb: { semmel: 1.5 } })).toEqual({ ok: false, grund: 'eingabe-ungueltig' })
    expect(pruefeBestellEingabe({ ...gut, korb: { semmel: 101 } })).toEqual({ ok: false, grund: 'eingabe-ungueltig' })
    expect(pruefeBestellEingabe({ ...gut, daten: { ...gut.daten, email: 'keine' } })).toEqual({ ok: false, grund: 'eingabe-ungueltig' })
    expect(pruefeBestellEingabe({ ...gut, daten: { ...gut.daten, name: '' } })).toEqual({ ok: false, grund: 'eingabe-ungueltig' })
    expect(pruefeBestellEingabe({ ...gut, daten: { ...gut.daten, zahlung: 'online' } })).toEqual({ ok: false, grund: 'zahlung-ungueltig' })
    expect(pruefeBestellEingabe(null).ok).toBe(false)
  })
})

describe('trenneHausnummer', () => {
  it('verschiebt eine Nummer am Ende der Straße ins leere Nummernfeld', () => {
    expect(trenneHausnummer('Hauptstraße 5', '')).toEqual({ strasse: 'Hauptstraße', hausnummer: '5' })
    expect(trenneHausnummer('Am Anger 12a / 3', '')).toEqual({ strasse: 'Am Anger', hausnummer: '12a/3' })
  })
  it('lässt alles stehen, wenn schon eine Nummer da ist oder keine am Ende steht', () => {
    expect(trenneHausnummer('Hauptstraße 5', '7')).toEqual({ strasse: 'Hauptstraße 5', hausnummer: '7' })
    expect(trenneHausnummer('Straße des 17. Juni', '')).toEqual({ strasse: 'Straße des 17. Juni', hausnummer: '' })
    expect(trenneHausnummer('12', '')).toEqual({ strasse: '12', hausnummer: '' })
  })
})
