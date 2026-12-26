import { beforeEach, describe, expect, it } from 'vitest'
import { GEMERKT_TAGE, imGebiet, liesGemerkt, merke, vergiss } from './lieferdaten'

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

describe('gemerkte Adresse', () => {
  const speicher = new Map<string, string>()
  beforeEach(() => {
    speicher.clear()
    Object.assign(globalThis, {
      window: { localStorage: { getItem: (k: string) => speicher.get(k) ?? null, setItem: (k: string, v: string) => speicher.set(k, v), removeItem: (k: string) => speicher.delete(k) } },
    })
  })

  it('verfällt nach einem Jahr ohne Bestellung', () => {
    merke('kornblume', { semmel: 2 }, null)
    const am = liesGemerkt('kornblume')!.am!
    expect(liesGemerkt('kornblume', am + (GEMERKT_TAGE - 1) * 86_400_000)).not.toBeNull()
    expect(liesGemerkt('kornblume', am + (GEMERKT_TAGE + 1) * 86_400_000)).toBeNull()
    expect(speicher.size).toBe(0)
  })

  it('lässt sich löschen', () => {
    merke('kornblume', { semmel: 2 }, null)
    vergiss('kornblume')
    expect(liesGemerkt('kornblume')).toBeNull()
  })
})
