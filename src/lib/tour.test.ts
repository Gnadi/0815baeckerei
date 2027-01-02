import { describe, expect, it } from 'vitest'
import { pruefeBestellung } from '../services/pruefeBestellung'
import { alsCsv, kartenAdresse, navigationsLink, routenLinks, telefonLink } from './tour'

const b = (nr: string, strasse: string, hinweis = '') => pruefeBestellung(nr, {
  nummer: nr, status: 'neu', zeit: '7:00', kunde: { name: 'Anna', email: 'a@x.at' }, adresse: { strasse, hausnummer: '3', plz: '4020' },
  hinweis, positionen: [{ id: 's', name: 'Semmel', preis: 0.6, menge: 4 }], gesamt: 4.4, zahlung: 'bar',
})

describe('Tour', () => {
  it('Adresse mit Ort', () => expect(kartenAdresse(b('1', 'Hauptstraße'), 'Linz')).toBe('Hauptstraße 3, 4020 Linz'))
  it('Navigation startet gleich zum Ziel', () => {
    const q = new URL(navigationsLink('Hauptstraße 3, 4020 Linz')).searchParams
    expect([q.get('destination'), q.get('dir_action')]).toEqual(['Hauptstraße 3, 4020 Linz', 'navigate'])
  })
  it('Telefonnummern ohne Leerzeichen und Schrägstriche', () => {
    expect(telefonLink('+43 660/123 45-67')).toBe('tel:+436601234567')
    expect(telefonLink('0732 12+34')).toBe('tel:07321234')
  })
  it('teilt lange Touren in Etappen zu zehn Halten', () => {
    const links = routenLinks(Array.from({ length: 12 }, (_, i) => `Gasse ${i}`))
    expect(links).toHaveLength(2)
    const erste = new URL(links[0]).searchParams
    expect(erste.get('destination')).toBe('Gasse 9')
    expect(erste.get('waypoints')?.split('|')).toHaveLength(9)
    expect(new URL(links[1]).searchParams.get('destination')).toBe('Gasse 11')
  })
  it('ein Halt braucht keine Zwischenziele', () => {
    expect(new URL(routenLinks(['A'])[0]).searchParams.has('waypoints')).toBe(false)
  })
})

describe('CSV', () => {
  it('Strichpunkte, BOM und maskierte Felder', () => {
    const csv = alsCsv([b('1', 'Hauptstraße', 'Hund; bellt "laut"')], 'Nummer;Status', (k) => k)
    expect(csv.startsWith('﻿Nummer;Status\r\n1;status.neu;7:00;Anna;')).toBe(true)
    expect(csv).toContain('"Hund; bellt ""laut"""')
    expect(csv).toContain('4× Semmel;4,40;zahlung.bar;;')
  })
  it('CSV führt keine Formeln aus Kundentexten aus', () => {
    const csv = alsCsv([b('1', 'Hauptstraße', '=HYPERLINK("http://boese.test";"x")'), b('2', '@SUM(A1)', '+43 1')], 'Nummer', (k) => k)
    expect(csv).toContain(`"'=HYPERLINK(""http://boese.test"";""x"")"`)
    expect(csv).toContain(";'+43 1")
    expect(csv).not.toMatch(/(^|;)"?[=+@-]/m)
  })
})
