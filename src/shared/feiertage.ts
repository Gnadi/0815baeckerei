import { tagSchluessel } from './zeit'

// Die gesetzlichen Feiertage in Österreich – als Vorschlag für die Schließtage einer Bäckerei.
// Manche liefern gerade an Feiertagen; deshalb trägt die Verwaltung sie nur auf Wunsch ein.

export type Feiertag =
  | 'neujahr' | 'dreikoenig' | 'ostermontag' | 'staatsfeiertag' | 'himmelfahrt' | 'pfingstmontag'
  | 'fronleichnam' | 'mariaHimmelfahrt' | 'nationalfeiertag' | 'allerheiligen' | 'mariaEmpfaengnis'
  | 'christtag' | 'stefanitag'

/** Ostersonntag nach der Gaußschen Osterformel (in der Form von Meeus/Jones/Butcher). */
export function ostersonntag(jahr: number): Date {
  const a = jahr % 19
  const b = Math.floor(jahr / 100)
  const c = jahr % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const monat = Math.floor((h + l - 7 * m + 114) / 31)
  const tag = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(jahr, monat - 1, tag)
}

const nachOstern = (ostern: Date, tage: number) => new Date(ostern.getFullYear(), ostern.getMonth(), ostern.getDate() + tage)

/** Alle Feiertage eines Jahres, nach Datum sortiert. */
export function feiertage(jahr: number): { tag: string; name: Feiertag }[] {
  const o = ostersonntag(jahr)
  const fest = (monat: number, tag: number) => new Date(jahr, monat - 1, tag)
  const liste: [Date, Feiertag][] = [
    [fest(1, 1), 'neujahr'], [fest(1, 6), 'dreikoenig'], [nachOstern(o, 1), 'ostermontag'],
    [fest(5, 1), 'staatsfeiertag'], [nachOstern(o, 39), 'himmelfahrt'], [nachOstern(o, 50), 'pfingstmontag'],
    [nachOstern(o, 60), 'fronleichnam'], [fest(8, 15), 'mariaHimmelfahrt'], [fest(10, 26), 'nationalfeiertag'],
    [fest(11, 1), 'allerheiligen'], [fest(12, 8), 'mariaEmpfaengnis'], [fest(12, 25), 'christtag'], [fest(12, 26), 'stefanitag'],
  ]
  return liste.map(([d, name]) => ({ tag: tagSchluessel(d), name })).sort((a, b) => a.tag.localeCompare(b.tag))
}

/** Die Feiertage von `heute` an für ein Jahr. */
export function kommendeFeiertage(heute: Date): { tag: string; name: Feiertag }[] {
  const ab = tagSchluessel(heute)
  const bis = tagSchluessel(new Date(heute.getFullYear() + 1, heute.getMonth(), heute.getDate()))
  return [...feiertage(heute.getFullYear()), ...feiertage(heute.getFullYear() + 1)].filter((f) => f.tag >= ab && f.tag < bis)
}

/** Der Name des Feiertags an diesem Tag ("2026-12-25"), oder null. */
export function feiertagAm(tag: string): Feiertag | null {
  return feiertage(Number(tag.slice(0, 4))).find((f) => f.tag === tag)?.name ?? null
}
