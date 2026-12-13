import { describe, expect, it } from 'vitest'
import { bereitPunkte } from './bereit'

const basis = {
  produktAnzahl: 0,
  einstellungen: { liefertage: [6], zeitfenster: ['6:00'], liefergebiet: { plz: [], strassen: [] } },
  kontakt: { firma: '', strasse: '', plz: '', ort: '', telefon: '', email: '', uid: '', firmenbuch: '', behoerde: '' },
} as unknown as Parameters<typeof bereitPunkte>[0]

describe('bereitPunkte', () => {
  it('nennt in fester Reihenfolge, was fehlt, und wohin man dafür geht', () => {
    const p = bereitPunkte(basis)
    expect(p.map((x) => x.schluessel)).toEqual(['sortiment', 'tage', 'gebiet', 'impressum'])
    expect(p.map((x) => x.ok)).toEqual([false, true, false, false])
    expect(p.find((x) => x.schluessel === 'impressum')?.zu).toBe('/verwaltung#kontakt')
  })
  it('hakt Sortiment und Gebiet ab, sobald sie da sind', () => {
    const p = bereitPunkte({ ...basis, produktAnzahl: 3, einstellungen: { ...basis.einstellungen, liefergebiet: { plz: ['4020'], strassen: [] } } })
    expect(p.filter((x) => x.ok).map((x) => x.schluessel)).toEqual(['sortiment', 'tage', 'gebiet'])
  })
})
