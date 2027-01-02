import { describe, expect, it } from 'vitest'
import { backliste, nachTour, pruefeBestellung } from './pruefeBestellung'

const b = (id: string, zeit: string, strasse: string, nr: string, positionen: { id: string; menge: number }[], status = 'neu') =>
  pruefeBestellung(id, { status, zeit, adresse: { strasse, hausnummer: nr }, positionen: positionen.map((p) => ({ ...p, name: p.id, preis: 1 })) })

describe('Verwaltung der Bestellungen', () => {
  it('Tour nach Fenster, Straße und Hausnummer', () => {
    const liste = [b('a', '7:30', 'Am Bach', '2', []), b('b', '7:00', 'Kirchengasse', '10', []), b('c', '7:00', 'Kirchengasse', '9', [])]
    expect(liste.sort(nachTour).map((x) => x.id)).toEqual(['c', 'b', 'a'])
  })
  it('die Ladung summiert, Storniertes zählt nicht', () => {
    const liste = [b('a', '7:00', 'X', '1', [{ id: 'semmel', menge: 4 }]), b('b', '7:00', 'X', '2', [{ id: 'semmel', menge: 2 }, { id: 'brot', menge: 1 }]), b('c', '7:00', 'X', '3', [{ id: 'semmel', menge: 9 }], 'storniert')]
    expect(backliste(liste)).toEqual([{ id: 'semmel', name: 'semmel', menge: 6 }, { id: 'brot', name: 'brot', menge: 1 }])
  })
  it('macht aus Kaputtem etwas Anzeigbares', () => {
    expect(pruefeBestellung('x', null)).toMatchObject({ id: 'x', status: 'neu', positionen: [], gesamt: 0 })
  })
})
