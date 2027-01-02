import { describe, expect, it } from 'vitest'
import { bereinigeRechte, darf, kontoBaeckereien, mitgliedschaftAus } from './rechte'

describe('Rechte', () => {
  it('Inhaber:innen dürfen alles, Mitarbeit nur Angehaktes, Team und Adresse nie', () => {
    const inhaber = { rolle: 'inhaber' as const, rechte: [] }
    const mit = { rolle: 'mitarbeit' as const, rechte: ['bestellungen' as const] }
    expect(darf(inhaber, 'adresse')).toBe(true)
    expect(darf(mit, 'bestellungen')).toBe(true)
    expect(darf(mit, 'sortiment')).toBe(false)
    expect(darf({ rolle: 'mitarbeit', rechte: ['bestellungen', 'sortiment', 'lieferung', 'stammdaten', 'auftritt', 'firmen'] }, 'team')).toBe(false)
    expect(darf(null, 'bestellungen')).toBe(false)
  })
  it('liest die Mitgliedschaft aus dem Bäckerei-Dokument', () => {
    const b = { mitglieder: { a: 'inhaber', b: 'mitarbeit', c: 'quatsch' }, rechte: { b: ['sortiment', 'gibtsnicht', 'sortiment'] } }
    expect(mitgliedschaftAus(b, 'a')?.rechte).toHaveLength(6)
    expect(mitgliedschaftAus(b, 'b')).toEqual({ rolle: 'mitarbeit', rechte: ['sortiment'] })
    expect(mitgliedschaftAus(b, 'c')).toBeNull()
    expect(mitgliedschaftAus(b, 'd')).toBeNull()
  })
  it('bereinigt Rechte', () => expect(bereinigeRechte(['auftritt', 'x', 'bestellungen'])).toEqual(['bestellungen', 'auftritt']))
  it('liest alte und neue Konten', () => {
    expect(kontoBaeckereien({ baeckereiId: 'b1', slug: 'kornblume', rolle: 'inhaber' })).toEqual({ b1: { slug: 'kornblume', rolle: 'inhaber' } })
    expect(kontoBaeckereien({ baeckereien: { b1: { slug: 'k', rolle: 'inhaber' }, b2: { slug: 'm', rolle: 'mitarbeit' } } })).toEqual({
      b1: { slug: 'k', rolle: 'inhaber' }, b2: { slug: 'm', rolle: 'mitarbeit' },
    })
    expect(kontoBaeckereien(null)).toEqual({})
  })
})
