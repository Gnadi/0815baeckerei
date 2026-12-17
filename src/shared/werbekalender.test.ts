import { describe, expect, it } from 'vitest'
import { naechstesMal, werbekalender } from './werbekalender'

const ohneUrlaub = { geschlossen: [] }
const namen = (heute: Date, e = ohneUrlaub, wochen = 8) => werbekalender(heute, e, wochen).map((x) => x.schluessel)

describe('werbekalender', () => {
  it('zeigt Anlässe, solange sie nicht vorbei sind, nach Beitragstermin sortiert', () => {
    const k = werbekalender(new Date(2026, 11, 14), ohneUrlaub)
    expect(k.map((x) => x.schluessel)).toEqual(['weihnachten', 'silvester', 'fasching', 'fastenzeit'])
    expect(k[0]).toMatchObject({ ereignis: '2026-12-24', beitragBis: '2026-12-12', anlass: 'urlaub' })
  })
  it('lässt Vergangenes weg und kennt den ersten Advent', () => {
    expect(namen(new Date(2026, 11, 14))).not.toContain('nikolaus')
    expect(werbekalender(new Date(2026, 10, 20), ohneUrlaub, 4).find((x) => x.schluessel === 'advent')?.ereignis).toBe('2026-11-29')
    expect(werbekalender(new Date(2027, 10, 20), ohneUrlaub, 4).find((x) => x.schluessel === 'advent')?.ereignis).toBe('2027-11-28')
  })
  it('rechnet bewegliche Feste von Ostern aus', () => {
    // Ostern 2027: 28. März; Faschingsdienstag 9. Februar, Aschermittwoch 10. Februar.
    const k = werbekalender(new Date(2027, 0, 20), ohneUrlaub, 10)
    expect(k.find((x) => x.schluessel === 'fasching')?.ereignis).toBe('2027-02-09')
    expect(k.find((x) => x.schluessel === 'fastenzeit')?.ereignis).toBe('2027-02-10')
    expect(k.find((x) => x.schluessel === 'ostern')?.ereignis).toBe('2027-03-28')
  })
  it('findet den Muttertag am zweiten Sonntag im Mai', () => {
    expect(werbekalender(new Date(2026, 3, 20), ohneUrlaub, 4).find((x) => x.schluessel === 'muttertag')?.ereignis).toBe('2026-05-10')
    expect(werbekalender(new Date(2027, 3, 20), ohneUrlaub, 4).find((x) => x.schluessel === 'muttertag')?.ereignis).toBe('2027-05-09')
  })
  it('geht über den Jahreswechsel', () => {
    // Am 28.12. steht Silvester noch an, und der Fasching 2027 kommt schon in Sicht.
    expect(namen(new Date(2026, 11, 28), ohneUrlaub, 8)).toEqual(expect.arrayContaining(['silvester', 'fasching']))
  })
  it('kündigt eingetragenen Betriebsurlaub zwei Wochen vorher an', () => {
    const e = { geschlossen: [{ von: '2027-01-11', bis: '2027-01-24' }, { von: '2026-08-01', bis: '2026-08-10' }] }
    const k = werbekalender(new Date(2026, 11, 28), e, 8).filter((x) => x.schluessel === 'urlaub')
    expect(k).toEqual([{ ereignis: '2027-01-11', beitragBis: '2026-12-28', schluessel: 'urlaub', art: 'urlaub', anlass: 'urlaub', bis: '2027-01-24' }])
  })
})

describe('naechstesMal', () => {
  it('nimmt das Fest in diesem Jahr, solange es nicht vorbei ist, sonst im nächsten', () => {
    expect(naechstesMal('silvester', new Date(2026, 11, 31, 15))).toEqual(new Date(2026, 11, 31))
    expect(naechstesMal('nikolaus', new Date(2026, 11, 16))).toEqual(new Date(2027, 11, 6))
    expect(naechstesMal('ostern', new Date(2026, 11, 16))).toEqual(new Date(2027, 2, 28))
    expect(naechstesMal('gibtsnicht', new Date(2026, 11, 16))).toBeNull()
  })
})
