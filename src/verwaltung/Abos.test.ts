import { describe, expect, it } from 'vitest'
import { pruefeAbo } from '../services/abos'
import { aboSummen } from './Abos'

describe('aboSummen', () => {
  it('zählt nur laufende Abos', () => {
    const a = pruefeAbo('a', { status: 'aktiv', positionen: [{ id: 's', name: 'Semmel', menge: 4 }] })
    const b = pruefeAbo('b', { status: 'aktiv', positionen: [{ id: 's', name: 'Semmel', menge: 2 }, { id: 'b', name: 'Brot', menge: 1 }] })
    const c = pruefeAbo('c', { status: 'pausiert', positionen: [{ id: 's', name: 'Semmel', menge: 9 }] })
    expect(aboSummen([a, b, c])).toEqual([{ name: 'Semmel', menge: 6 }, { name: 'Brot', menge: 1 }])
  })
  it('macht aus Kaputtem etwas Anzeigbares', () => {
    expect(pruefeAbo('x', { wochentag: 9, status: 'quatsch' })).toMatchObject({ wochentag: 0, status: 'aktiv', positionen: [] })
  })
})
