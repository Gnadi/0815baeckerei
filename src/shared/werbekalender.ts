import type { Anlass } from './anlaesse'
import { ostersonntag } from './feiertage'
import type { Einstellungen } from './typen'
import { ausSchluessel, tagSchluessel } from './zeit'

// Ein Redaktionskalender: Wann lohnt sich ein Beitrag oder Flyer? Er schlägt nur vor (Saison,
// Feste, eingetragener Betriebsurlaub), schreibt nichts und verschickt nichts. Die Texte zu den
// Anlässen stehen in verwaltung.json (kalender.ereignisse.<schluessel>).

export type KalenderArt = 'saison' | 'fest' | 'urlaub'

export interface KalenderEintrag {
  /** Der Tag des Anlasses selbst, „2026-12-24“. */
  ereignis: string
  /** Bis dahin sollte der Beitrag draußen sein; liegt der Tag in der Vergangenheit, ist er „jetzt“ fällig. */
  beitragBis: string
  /** Schlüssel in den Übersetzungen. */
  schluessel: string
  art: KalenderArt
  /** Welche Vorlage unter „Werbung“ dazu passt. */
  anlass: Anlass
  /** Bei Betriebsurlaub das letzte Tag der Schließzeit. */
  bis?: string
}

const plus = (d: Date, tage: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + tage)
const fest = (jahr: number, monat: number, tag: number) => new Date(jahr, monat - 1, tag)

/** Der n-te Sonntag eines Monats. */
function sonntag(jahr: number, monat: number, n: number): Date {
  const erster = fest(jahr, monat, 1)
  return fest(jahr, monat, 1 + ((7 - erster.getDay()) % 7) + (n - 1) * 7)
}

/** Der erste Advent: drei Wochen vor dem vierten, dem letzten Sonntag vor dem 25. Dezember. */
const ersterAdvent = (jahr: number) => plus(fest(jahr, 12, 24), -fest(jahr, 12, 24).getDay() - 21)

interface Vorlage {
  schluessel: string
  art: KalenderArt
  anlass: Anlass
  /** So viele Tage vorher soll der Beitrag draußen sein. */
  vorlauf: number
  datum: (jahr: number) => Date
}

// Österreichische Bäckerei-Jahreszeit. Bewegliche Feste hängen an Ostern.
const VORLAGEN: Vorlage[] = [
  { schluessel: 'valentinstag', art: 'fest', anlass: 'allgemein', vorlauf: 5, datum: (j) => fest(j, 2, 14) },
  { schluessel: 'fasching', art: 'saison', anlass: 'neu', vorlauf: 14, datum: (j) => plus(ostersonntag(j), -47) },
  { schluessel: 'fastenzeit', art: 'saison', anlass: 'neu', vorlauf: 4, datum: (j) => plus(ostersonntag(j), -46) },
  { schluessel: 'ostern', art: 'saison', anlass: 'neu', vorlauf: 14, datum: (j) => ostersonntag(j) },
  { schluessel: 'muttertag', art: 'fest', anlass: 'allgemein', vorlauf: 10, datum: (j) => sonntag(j, 5, 2) },
  { schluessel: 'allerheiligen', art: 'saison', anlass: 'neu', vorlauf: 12, datum: (j) => fest(j, 11, 1) },
  { schluessel: 'martini', art: 'fest', anlass: 'neu', vorlauf: 7, datum: (j) => fest(j, 11, 11) },
  { schluessel: 'advent', art: 'saison', anlass: 'neu', vorlauf: 7, datum: ersterAdvent },
  { schluessel: 'nikolaus', art: 'fest', anlass: 'neu', vorlauf: 7, datum: (j) => fest(j, 12, 6) },
  { schluessel: 'weihnachten', art: 'fest', anlass: 'urlaub', vorlauf: 12, datum: (j) => fest(j, 12, 24) },
  { schluessel: 'silvester', art: 'fest', anlass: 'neu', vorlauf: 7, datum: (j) => fest(j, 12, 31) },
]

/** Wie früh der Betriebsurlaub angekündigt wird. */
export const URLAUB_VORLAUF = 14

/**
 * Was in den nächsten `wochen` Wochen ansteht, nach Beitragstermin sortiert. Ein Anlass kommt, solange er
 * noch nicht vorbei ist und sein Beitragstermin im Zeitraum liegt. `heute` ist die Wanduhr der Bäckerei.
 */
export function werbekalender(heute: Date, e: Pick<Einstellungen, 'geschlossen'>, wochen = 8): KalenderEintrag[] {
  const von = tagSchluessel(heute)
  const bis = tagSchluessel(plus(heute, wochen * 7))
  const liste: KalenderEintrag[] = []
  for (const jahr of [heute.getFullYear(), heute.getFullYear() + 1]) {
    for (const v of VORLAGEN) {
      const ereignis = v.datum(jahr)
      const eintrag = { ereignis: tagSchluessel(ereignis), beitragBis: tagSchluessel(plus(ereignis, -v.vorlauf)), schluessel: v.schluessel, art: v.art, anlass: v.anlass }
      liste.push(eintrag)
    }
  }
  for (const z of e.geschlossen) {
    const anfang = ausSchluessel(z.von)
    if (anfang) liste.push({ ereignis: z.von, beitragBis: tagSchluessel(plus(anfang, -URLAUB_VORLAUF)), schluessel: 'urlaub', art: 'urlaub', anlass: 'urlaub', bis: z.bis })
  }
  return liste
    .filter((x) => x.ereignis >= von && x.beitragBis <= bis)
    .sort((a, b) => a.beitragBis.localeCompare(b.beitragBis) || a.ereignis.localeCompare(b.ereignis))
}

/** Die Feste und Jahreszeiten des Kalenders, in der Reihenfolge des Jahres. */
export const SAISON = VORLAGEN.map((v) => v.schluessel)
export type Saison = (typeof SAISON)[number]

/** Wann ein Fest das nächste Mal ist (heute zählt noch), oder null, wenn es das nicht gibt. */
export function naechstesMal(schluessel: string, heute: Date): Date | null {
  const v = VORLAGEN.find((x) => x.schluessel === schluessel)
  if (!v) return null
  const tag = fest(heute.getFullYear(), heute.getMonth() + 1, heute.getDate())
  const diesesJahr = v.datum(heute.getFullYear())
  return diesesJahr >= tag ? diesesJahr : v.datum(heute.getFullYear() + 1)
}
