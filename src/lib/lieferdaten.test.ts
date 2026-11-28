import { describe, expect, it } from 'vitest'
import { imGebiet } from './lieferdaten'

describe('imGebiet', () => {
  const nurPlz = { plz: ['4020', '4040'], strassen: [] }
  const mitStrassen = { plz: ['4020'], strassen: ['Hauptstraße', 'Kirchengasse', 'Am Bach'] }

  it('ohne Straßenliste zählt die Postleitzahl', () => {
    expect(imGebiet({ strasse: 'Irgendwo 3', plz: '4040' }, nurPlz)).toBe(true)
    expect(imGebiet({ strasse: 'Irgendwo 3', plz: '1010' }, nurPlz)).toBe(false)
  })
  it('erkennt Straßen, auch kleingeschrieben und abgekürzt', () => {
    expect(imGebiet({ strasse: 'Kirchengasse 3', plz: '4020' }, mitStrassen)).toBe(true)
    expect(imGebiet({ strasse: 'hauptstr. 12', plz: '4020' }, mitStrassen)).toBe(true)
    expect(imGebiet({ strasse: 'Am Bach 1/4', plz: '' }, mitStrassen)).toBe(true)
  })
  it('andere Straßen liegen außerhalb', () => {
    expect(imGebiet({ strasse: 'Landstraße 5', plz: '4020' }, mitStrassen)).toBe(false)
  })
})
