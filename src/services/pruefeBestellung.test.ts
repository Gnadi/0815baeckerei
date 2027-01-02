import { describe, expect, it } from 'vitest'
import { nachTour, pruefeBestellung } from './pruefeBestellung'

const b = (id: string, zeit: string, strasse: string, nr: string, positionen: { id: string; menge: number }[]) =>
  pruefeBestellung(id, { status: 'neu', zeit, adresse: { strasse, hausnummer: nr }, positionen: positionen.map((p) => ({ ...p, name: p.id, preis: 1 })) })

describe('Verwaltung der Bestellungen', () => {
  it('Tour nach Fenster, Straße und Hausnummer', () => {
    const liste = [b('a', '7:30', 'Am Bach', '2', []), b('b', '7:00', 'Kirchengasse', '10', []), b('c', '7:00', 'Kirchengasse', '9', [])]
    expect(liste.sort(nachTour).map((x) => x.id)).toEqual(['c', 'b', 'a'])
  })
  it('macht aus Kaputtem etwas Anzeigbares', () => {
    expect(pruefeBestellung('x', null)).toMatchObject({ id: 'x', status: 'neu', positionen: [], gesamt: 0 })
  })
})
