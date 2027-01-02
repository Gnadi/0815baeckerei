import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { abstand, findeAdresse, leseAdressblatt } from '../src/lib/adressregister'

// scripts/adressregister.mjs schreibt, src/lib/adressregister.ts liest: Beide müssen dasselbe Format meinen.
describe('public/adressen', () => {
  it('passt zum Leser, auch über zwei Postleitzahlen hinweg', () => {
    const lade = (plz: string) => leseAdressblatt(JSON.parse(readFileSync(`public/adressen/${plz}.json`, 'utf8')))!
    const linz = findeAdresse(lade('4020'), 'Hauptplatz', '1')!
    // Vom Linzer Hauptplatz über die Donau zum Urfahraner Anfang der Hauptstraße ist es ein guter halber Kilometer,
    // zum Stephansplatz in Wien (anderer Meridianstreifen) sind es rund 155.
    expect(abstand(linz, findeAdresse(lade('4040'), 'Hauptstraße', '1')!)).toBeGreaterThan(300)
    expect(abstand(linz, findeAdresse(lade('4040'), 'Hauptstraße', '1')!)).toBeLessThan(900)
    expect(Math.round(abstand(linz, findeAdresse(lade('1010'), 'Stephansplatz', '1')!) / 10_000)).toBe(16)
    expect(readFileSync('public/adressen/LIZENZ.txt', 'utf8')).toContain(`Stichtagsdaten vom ${lade('4020').stand}`)
  })
})
