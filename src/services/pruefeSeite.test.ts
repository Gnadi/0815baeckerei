import { describe, expect, it } from 'vitest'
import { pruefeSeite } from './pruefeSeite'

describe('pruefeSeite', () => {
  it('füllt Fehlendes mit Standardwerten', () => {
    const s = pruefeSeite('id1', 'huber', { name: 'Huber' })
    expect(s.name).toBe('Huber')
    expect(s.unterschrift).toBe('Huber')
    expect(s.einstellungen.liefertage).toEqual([])
    expect(s.einstellungen.kapazitaet).toBe(40)
    expect(s.produkte).toEqual([])
  })
  it('lässt kaputte Produkte und unbekannte Allergene weg', () => {
    const s = pruefeSeite('id1', 'huber', {
      produkte: [
        { id: 'a', name: 'Semmel', preis: 0.6, form: 'semmel', kontingent: 10, allergene: ['A', 'X'] },
        { id: 'b', name: '', preis: 1 },
        { id: 'c', name: 'Ohne Preis' },
      ],
      einstellungen: { liefertage: [6, 0, 9, 'x'] },
    })
    expect(s.produkte.map((p) => p.id)).toEqual(['a'])
    expect(s.produkte[0].allergene).toEqual(['A'])
    expect(s.einstellungen.liefertage).toEqual([6, 0])
  })
})
