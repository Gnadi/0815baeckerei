import type { Punkt } from './adressregister'
import { kurzerWeg } from './route'
import { backliste, nachTour, type VerwalteteBestellung } from '../services/pruefeBestellung'
import { minuten } from '../shared/bereinigen'
import { normaleStrasse } from '../shared/bestellung'

// Touren: Die Bäckerei teilt ihre Straßen auf Autos oder Räder auf. Die Reihenfolge der Halte berechnet die App aus
// der Lage der Adressen (route.ts); wer lieber immer dieselbe Runde fährt, schaltet das ab und ordnet die Straßen selbst.
// Reine Funktionen, damit sie testbar sind.

export interface Tour {
  id: string
  name: string
  /** „4020 Hauptstraße“, in Fahrtreihenfolge. Mit PLZ, weil es Hauptstraßen in jedem Ort gibt. */
  strassen: string[]
}

/** MAX_TOUREN steht auch in firestore.rules (gueltigeTouren). */
export const MAX_TOUREN = 10
export const MAX_STRASSEN = 300
export const MAX_TOURNAME = 40
/** Tour-ID in Links für alles, was keiner Tour zugeteilt ist. */
export const OHNE_TOUR = 'ohne'

/** So steht eine Straße in der Tour. */
export const strasseVon = (b: VerwalteteBestellung) => `${b.adresse.plz.trim()} ${b.adresse.strasse.trim()}`.trim()

/** Zum Vergleichen: Kundschaft schreibt „Hauptstr.“, „Hauptstrasse“ und „hauptstraße“. */
export const strassenSchluessel = (strasse: string) => normaleStrasse(strasse).replace(/ß/g, 'ss').replace(/\s+/g, ' ')

/** Touren aus Firestore. Jede Straße gehört höchstens zu einer Tour, sonst stünde ein Halt auf zwei Ladelisten. */
export function bereinigeTouren(roh: unknown): Tour[] {
  const ids = new Set<string>()
  const vergeben = new Set<string>()
  const touren: Tour[] = []
  for (const r of Array.isArray(roh) ? roh : []) {
    const t = (typeof r === 'object' && r !== null ? r : {}) as Record<string, unknown>
    if (typeof t.id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(t.id) || t.id === OHNE_TOUR || ids.has(t.id) || touren.length >= MAX_TOUREN) continue
    ids.add(t.id)
    const strassen: string[] = []
    for (const s of Array.isArray(t.strassen) ? t.strassen : []) {
      if (typeof s !== 'string' || !s.trim() || s.length > 100 || strassen.length >= MAX_STRASSEN) continue
      const k = strassenSchluessel(s)
      if (vergeben.has(k)) continue
      vergeben.add(k)
      strassen.push(s.trim())
    }
    touren.push({ id: t.id, name: typeof t.name === 'string' ? t.name.trim().slice(0, MAX_TOURNAME) : '', strassen })
  }
  return touren
}

export interface TourTeil {
  /** null: Halte, deren Straße noch in keiner Tour steht (oder es gibt gar keine Touren). */
  tour: Tour | null
  halte: VerwalteteBestellung[]
}

/** Wo die Bäckerei und die Halte (nach Bestell-ID) liegen; was das Adressregister nicht kennt, fehlt. */
export interface Lagen {
  start: Punkt | null
  halte: Map<string, Punkt>
}

/**
 * Der kürzeste Weg, Lieferfenster für Lieferfenster: Jedes beginnt dort, wo das vorige aufhört. Halte ohne bekannte
 * Lage kommen ans Ende ihres Fensters, in der bisherigen Reihenfolge.
 */
function nachWeg(halte: VerwalteteBestellung[], lagen: Lagen): VerwalteteBestellung[] {
  let hier = lagen.start
  return [...new Set(halte.map((x) => x.zeit))].flatMap((zeit) => {
    const fenster = halte.filter((x) => x.zeit === zeit)
    const bekannt = fenster.filter((x) => lagen.halte.has(x.id))
    const weg = kurzerWeg(bekannt.map((x) => lagen.halte.get(x.id)!), hier).map((i) => bekannt[i])
    if (weg.length) hier = lagen.halte.get(weg[weg.length - 1].id)!
    return [...weg, ...fenster.filter((x) => !lagen.halte.has(x.id))]
  })
}

/**
 * Teilt die Bestellungen eines Tages auf die Touren auf. Innerhalb einer Tour zählt zuerst das Lieferfenster – das
 * ist der Kundschaft versprochen –, dann mit `lagen` der kürzeste Weg, sonst die Reihenfolge der Straßen und die
 * Hausnummer. Touren ohne Halt fehlen.
 */
export function teileAuf(bestellungen: VerwalteteBestellung[], touren: Tour[], lagen: Lagen | null = null): TourTeil[] {
  const platz = new Map<string, { tour: number; nr: number }>()
  touren.forEach((t, tour) => t.strassen.forEach((s, nr) => platz.set(strassenSchluessel(s), { tour, nr })))
  const teile: TourTeil[] = touren.map((tour) => ({ tour, halte: [] }))
  const ohne: TourTeil = { tour: null, halte: [] }
  const nr = new Map<string, number>()
  for (const b of bestellungen) {
    const p = platz.get(strassenSchluessel(strasseVon(b)))
    nr.set(b.id, p?.nr ?? 0)
    ;(p ? teile[p.tour] : ohne).halte.push(b)
  }
  const fenster = (b: VerwalteteBestellung) => minuten(b.zeit || '0:00') || 0
  for (const t of [...teile, ohne]) {
    t.halte.sort((a, b) => fenster(a) - fenster(b) || nr.get(a.id)! - nr.get(b.id)! || nachTour(a, b))
    if (lagen) t.halte = nachWeg(t.halte, lagen)
  }
  return [...teile, ohne].filter((t) => t.halte.length > 0)
}

/** Straßen der Bestellungen, die noch in keiner Tour stehen, mit Anzahl der Halte. */
export function offeneStrassen(bestellungen: VerwalteteBestellung[], touren: Tour[]): { strasse: string; halte: number }[] {
  const vergeben = new Set(touren.flatMap((t) => t.strassen.map(strassenSchluessel)))
  const offen = new Map<string, { strasse: string; halte: number }>()
  for (const b of bestellungen) {
    const strasse = strasseVon(b)
    const k = strassenSchluessel(strasse)
    if (!k || vergeben.has(k)) continue
    offen.set(k, { strasse: offen.get(k)?.strasse ?? strasse, halte: (offen.get(k)?.halte ?? 0) + 1 })
  }
  return [...offen.values()].sort((a, b) => a.strasse.localeCompare(b.strasse, 'de'))
}

/** Stellt eine Straße ans Ende einer Tour; `tourId` null nimmt sie aus allen Touren. */
export function setzeStrasse(touren: Tour[], strasse: string, tourId: string | null): Tour[] {
  const k = strassenSchluessel(strasse)
  return touren.map((t) => {
    const rest = t.strassen.filter((s) => strassenSchluessel(s) !== k)
    return { ...t, strassen: t.id === tourId ? [...rest, strasse] : rest }
  })
}

/** Tauscht eine Straße mit ihrer Nachbarin (`um` -1 nach oben, 1 nach unten). */
export function verschiebeStrasse(touren: Tour[], tourId: string, index: number, um: -1 | 1): Tour[] {
  return touren.map((t) => {
    const ziel = index + um
    if (t.id !== tourId || ziel < 0 || ziel >= t.strassen.length) return t
    const strassen = [...t.strassen]
    ;[strassen[index], strassen[ziel]] = [strassen[ziel], strassen[index]]
    return { ...t, strassen }
  })
}

/** Was ins Auto muss und was an den Türen zu kassieren ist. Stornierte zählen nicht. */
export function ladeliste(halte: VerwalteteBestellung[]) {
  const offen = halte.filter((x) => x.status !== 'storniert')
  const summe = (zahlung: 'bar' | 'karte') => Math.round(offen.filter((x) => x.zahlung === zahlung).reduce((s, x) => s + x.gesamt, 0) * 100) / 100
  return {
    sackerl: offen.length,
    geliefert: offen.filter((x) => x.status === 'geliefert').length,
    gebaeck: backliste(offen),
    bar: summe('bar'),
    karte: summe('karte'),
  }
}
