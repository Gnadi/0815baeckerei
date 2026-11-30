import { describe, expect, it } from 'vitest'
import { pruefeProdukt } from './pruefen'
import { ausVorlage, schonDa, SORTIMENT_VORLAGE } from './sortimentVorlage'

describe('Sortiment-Vorlage', () => {
  it('jedes Gebäck besteht die Prüfung der Verwaltung, in beiden Sprachen', () => {
    for (const v of SORTIMENT_VORLAGE) {
      for (const sprache of ['de', 'en'] as const) expect(pruefeProdukt(ausVorlage(v, sprache, 1))).toBeNull()
    }
  })
  it('kommt pausiert ins Sortiment, damit niemand ungeprüfte Allergene veröffentlicht', () => {
    expect(SORTIMENT_VORLAGE.every((v) => ausVorlage(v, 'de', 0).aktiv === false)).toBe(true)
  })
  it('Schlüssel sind eindeutig', () => {
    expect(new Set(SORTIMENT_VORLAGE.map((v) => v.schluessel)).size).toBe(SORTIMENT_VORLAGE.length)
  })
  it('erkennt, was schon im Sortiment steht', () => {
    const semmel = SORTIMENT_VORLAGE[0]
    expect(schonDa(semmel, [' kaisersemmel '])).toBe(true)
    expect(schonDa(semmel, ['Kaiser roll'])).toBe(true)
    expect(schonDa(semmel, ['Semmel'])).toBe(false)
  })
})
