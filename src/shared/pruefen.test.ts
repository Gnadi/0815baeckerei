import { describe, expect, it } from 'vitest'
import { DEMO_BAECKEREI } from '../demo/demoDaten'
import { bereinigeEinstellungen, bereinigeProdukt, normalZeit } from './bereinigen'
import { fensterAus, preisAus, pruefeEinstellungen, pruefeProdukt, type ProduktDaten } from './pruefen'

const E = DEMO_BAECKEREI.einstellungen
const P: ProduktDaten = { name: 'Semmel', notiz: '', preis: 0.6, form: 'semmel', kontingent: 100, allergene: ['A'], reihenfolge: 1, aktiv: true, nurFirmen: false }

describe('pruefeEinstellungen', () => {
  it('die Demo-Bäckerei ist gültig', () => expect(pruefeEinstellungen(E)).toBeNull())
  it('nennt das Feld, das nicht passt', () => {
    expect(pruefeEinstellungen({ ...E, liefertage: [] })).toBe('liefertage')
    expect(pruefeEinstellungen({ ...E, bestellschluss: { tageVorher: 1, uhrzeit: '25:00' } })).toBe('bestellschluss')
    expect(pruefeEinstellungen({ ...E, zeitfenster: [] })).toBe('zeitfenster')
    expect(pruefeEinstellungen({ ...E, kapazitaet: -1 })).toBe('kapazitaet')
    expect(pruefeEinstellungen({ ...E, kapazitaet: 501 })).toBe('kapazitaet')
    expect(pruefeEinstellungen({ ...E, gratisAb: -1 })).toBe('gratisAb')
    expect(pruefeEinstellungen({ ...E, liefergebiet: { plz: ['x'], strassen: [] } })).toBe('liefergebiet')
  })
  it('Backstube nach dem ersten Lieferfenster oder Bestellschluss danach geht nicht', () => {
    expect(pruefeEinstellungen({ ...E, backbeginn: '7:00' })).toBe('reihenfolge')
    expect(pruefeEinstellungen({ ...E, bestellschluss: { tageVorher: 0, uhrzeit: '4:00' } })).toBe('reihenfolge')
    expect(pruefeEinstellungen({ ...E, bestellschluss: { tageVorher: 0, uhrzeit: '1:00' } })).toBeNull()
  })
})

describe('pruefeProdukt', () => {
  it('nimmt Gültiges', () => expect(pruefeProdukt(P)).toBeNull())
  it('nennt das Feld', () => {
    expect(pruefeProdukt({ ...P, name: ' ' })).toBe('name')
    expect(pruefeProdukt({ ...P, preis: NaN })).toBe('preis')
    expect(pruefeProdukt({ ...P, kontingent: 1.5 })).toBe('kontingent')
    expect(pruefeProdukt({ ...P, allergene: ['A', 'A'] })).toBe('allergene')
  })
})

describe('preisAus', () => {
  it('liest Komma und Punkt, sonst NaN', () => {
    expect(preisAus('0,60')).toBe(0.6)
    expect(preisAus('4.9 €')).toBe(4.9)
    expect(preisAus('12')).toBe(12)
    expect(preisAus('1,234')).toBeNaN()
    expect(preisAus('abc')).toBeNaN()
  })
})

describe('fensterAus', () => {
  it('erzeugt Fenster im Abstand ihrer Länge', () => {
    expect(fensterAus('06:30', '8:30', 30)).toEqual(['6:30', '7:00', '7:30', '8:00', '8:30'])
    expect(fensterAus('6:00', '7:00', 45)).toEqual(['6:00', '6:45'])
    expect(fensterAus('8:00', '7:00', 30)).toEqual([])
  })
})

describe('bereinigen', () => {
  it('macht aus Kaputtem gültige Einstellungen', () => {
    const e = bereinigeEinstellungen({ liefertage: [6, 6, 9], zeitfenster: ['8:00', 'x', '06:30'], kapazitaet: 9999, bestellschluss: { uhrzeit: 'spät' } })
    expect(e.liefertage).toEqual([6])
    expect(e.zeitfenster).toEqual(['6:30', '8:00'])
    expect(e.kapazitaet).toBe(500)
    expect(e.plaetzeZeigen).toBe(true)
    expect(e.bestellschluss).toEqual({ tageVorher: 1, uhrzeit: '18:00' })
  })
  it('Produkte ohne Namen oder mit negativem Preis fallen weg', () => {
    expect(bereinigeProdukt('a', { name: 'Semmel', preis: 0.6 })).toMatchObject({ id: 'a', form: 'semmel', allergene: [] })
    expect(bereinigeProdukt('b', { name: '', preis: 1 })).toBeNull()
    expect(bereinigeProdukt('c', { name: 'X', preis: -1 })).toBeNull()
  })
  it('normalisiert Uhrzeiten', () => expect(normalZeit('06:05')).toBe('6:05'))
})

describe('Begrenzung der Bestellungen', () => {
  it('0 heißt unbegrenzt und ist gültig', () => {
    expect(pruefeEinstellungen({ ...E, kapazitaet: 0 })).toBeNull()
    expect(bereinigeEinstellungen({ ...E, kapazitaet: 0 }).kapazitaet).toBe(0)
  })
  it('die Anzeige der Plätze ist standardmäßig an und lässt sich abschalten', () => {
    expect(bereinigeEinstellungen({ ...E }).plaetzeZeigen).toBe(true)
    expect(bereinigeEinstellungen({ ...E, plaetzeZeigen: false }).plaetzeZeigen).toBe(false)
    expect(pruefeEinstellungen({ ...E, plaetzeZeigen: 'ja' as unknown as boolean })).toBe('kapazitaet')
  })
})
