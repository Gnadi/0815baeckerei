import { describe, expect, it } from 'vitest'
import { pruefeBestellung } from '../services/pruefeBestellung'
import { aufstellungCsv, aufstellungen, monate, spanneVon } from './aufstellung'

const p = (id: string, preis: number, menge: number, name = id) => ({ id, name, preis, menge })
const b = (liefertag: string, positionen: ReturnType<typeof p>[], mehr: Record<string, unknown> = {}) => pruefeBestellung(`b-${Math.random()}`, {
  liefertag, positionen, status: 'geliefert', nummer: 'AB-1', zahlung: 'rechnung', firmaId: 'f1', firmaName: 'Hotel Probe', firmaOrtName: 'Küche',
  adresse: { strasse: 'Uferweg', hausnummer: '3' }, gesamt: Math.round(positionen.reduce((s, x) => s + x.preis * x.menge, 0) * 100) / 100, ...mehr,
})

describe('Monatsaufstellung', () => {
  it('Monate: der laufende zuerst, über den Jahreswechsel, auch am 31.', () => {
    const m = monate(new Date(2027, 2, 31))
    expect(m.slice(0, 4)).toEqual(['2027-03', '2027-02', '2027-01', '2026-12'])
    expect(m).toHaveLength(12)
    expect(spanneVon('2027-02')).toEqual({ von: '2027-02-01', bis: '2027-02-28' })
    expect(spanneVon('2026-12')).toEqual({ von: '2026-12-01', bis: '2026-12-31' })
  })
  it('bleibt abrechenbar, wenn die Kundendaten gelöscht sind', () => {
    const leer = b('2026-12-02', [p('semmel', 0.5, 10)], { firmaName: '' })
    expect(aufstellungen([leer], '2027-01-02')[0]).toMatchObject({ firma: { name: '–' }, betrag: 5 })
    expect(aufstellungen([b('2026-12-01', [p('semmel', 0.5, 10)]), leer], '2027-01-02')[0].firma.name).toBe('Hotel Probe')
  })
  it('summiert je Gebäck und Preis; eine Preisänderung im Monat gibt zwei Zeilen', () => {
    const [a] = aufstellungen([b('2026-12-02', [p('semmel', 0.48, 100), p('brot', 3.9, 2)]), b('2026-12-01', [p('semmel', 0.48, 50)]), b('2026-12-20', [p('semmel', 0.5, 10)])], '2027-01-02')
    expect(a.zeilen).toEqual([
      { id: 'brot', name: 'brot', preis: 3.9, menge: 2, betrag: 7.8 },
      { id: 'semmel', name: 'semmel', preis: 0.48, menge: 150, betrag: 72 },
      { id: 'semmel', name: 'semmel', preis: 0.5, menge: 10, betrag: 5 },
    ])
    expect(a).toMatchObject({ stueck: 162, betrag: 84.8 })
    expect(a.lieferungen.map((x) => x.liefertag)).toEqual(['2026-12-01', '2026-12-02', '2026-12-20'])
  })
  it('beide Tabellen ergeben auf den Cent dieselbe Summe', () => {
    const viele = Array.from({ length: 31 }, (_, i) => b(`2026-12-${String(i + 1).padStart(2, '0')}`, [p('a', 0.07, 3 + i), p('b', 1.1, 7), p('c', 0.29, 11)]))
    const [a] = aufstellungen(viele, '2027-01-02')
    expect(Math.round(a.zeilen.reduce((s, z) => s + z.betrag, 0) * 100) / 100).toBe(a.betrag)
    expect(a.orte).toEqual([{ name: 'Küche', lieferungen: 31, betrag: a.betrag }])
  })
  it('ohne Stornos und Haushalte; was nach heute kommt, steht extra', () => {
    const liste = [
      b('2027-01-02', [p('semmel', 1, 1)]), b('2027-01-03', [p('semmel', 1, 5)]), b('2027-01-01', [p('semmel', 1, 9)], { status: 'storniert' }),
      b('2027-01-01', [p('semmel', 1, 9)], { firmaId: null }), b('2027-01-09', [p('semmel', 1, 7)], { firmaId: 'f2', firmaName: 'Café Anders' }),
    ]
    expect(aufstellungen(liste, '2027-01-02').map((a) => [a.firma.name, a.betrag, a.geplant])).toEqual([
      ['Café Anders', 0, { lieferungen: 1, betrag: 7 }], ['Hotel Probe', 1, { lieferungen: 1, betrag: 5 }],
    ])
  })
  it('meldet nicht Abgehaktes nur, wenn die Bäckerei sonst abhakt', () => {
    const offen = b('2026-12-01', [p('semmel', 1, 1)], { status: 'neu' })
    expect(aufstellungen([offen], '2027-01-02')[0].nichtAbgehakt).toBe(0)
    expect(aufstellungen([offen, b('2026-12-02', [p('semmel', 1, 1)])], '2027-01-02')[0].nichtAbgehakt).toBe(1)
  })
  it('CSV: eine Zeile je Gebäck und Lieferung, Formeln bleiben Text', () => {
    const csv = aufstellungCsv(aufstellungen([b('2026-12-01', [p('semmel', 0.48, 120), p('brot', 3.9, 2)], { firmaName: '=Hotel; "Probe"', firmaOrtName: '' })], '2027-01-02'), 'Firma;Tag')
    expect(csv.split('\r\n')).toEqual(['\ufeffFirma;Tag', `"'=Hotel; ""Probe""";2026-12-01;AB-1;Uferweg 3;semmel;120;0,48;57,60`, `"'=Hotel; ""Probe""";2026-12-01;AB-1;Uferweg 3;brot;2;3,90;7,80`, ''])
  })
})
