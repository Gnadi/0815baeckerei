import { pruefeKorb } from './bestellung'
import { MAX_MENGE_FIRMA, ORT_ID_MUSTER, type FirmenDaten } from './firma'
import type { Warenkorb, Wochentag } from './typen'
import { ausSchluessel, tagSchluessel } from './zeit'

// Dauerbestellung einer Firma: je Lieferort und Wochentag, was jede Woche kommen soll. Der Plan steht in der
// Firma (`firmen/{id}.dauer`); die Function legt daraus echte Bestellungen an (functions/src/dauer.ts), für
// genau die Tage, die die Firma gerade auch selbst bestellen könnte. Browser und Function rechnen mit diesem Code.

/** Ort-ID → Wochentag → Korb. Leere Körbe und Orte ohne Tage stehen nicht drin. */
export type DauerPlan = Record<string, Partial<Record<Wochentag, Warenkorb>>>

export interface Dauer {
  plan: DauerPlan
  /** In dieser Zeit (beide Tage mit) kommt nichts aus dem Plan: Betriebsurlaub, Zwischensaison. */
  pause: { von: string; bis: string } | null
  /** Namen der Produkte im Plan, damit auch lesbar bleibt, was gerade nicht am Zettel steht. */
  namen: Record<string, string>
}

export const WOCHE: readonly Wochentag[] = [1, 2, 3, 4, 5, 6, 0]
export const KEINE_DAUER: Dauer = { plan: {}, pause: null, namen: {} }

export type DauerFehler = 'eingabe-ungueltig' | 'pause-ungueltig' | 'produkt-fehlt' | 'zu-wenig'

const objekt = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
export const hatPlan = (plan: DauerPlan) => Object.values(plan).some((tage) => Object.keys(tage).length > 0)
export const produkteIm = (plan: DauerPlan) => new Set(Object.values(plan).flatMap((tage) => Object.values(tage).flatMap((korb) => Object.keys(korb))))

function pausenzeit(roh: unknown): Dauer['pause'] | undefined {
  if (roh === null || roh === undefined) return null
  const { von, bis } = objekt(roh)
  const a = ausSchluessel(von)
  const b = ausSchluessel(bis)
  return a && b && a <= b ? { von: tagSchluessel(a), bis: tagSchluessel(b) } : undefined
}

/**
 * Prüft einen Plan gegen die Firma. `bisher` ist der gespeicherte: Was darin schon stand, darf bleiben, auch wenn
 * es gerade nicht mehr auf der Preisliste ist – sonst ließe sich nichts anderes ändern, ohne es zu verlieren.
 */
export function pruefeDauer(
  roh: unknown, f: Pick<FirmenDaten, 'orte' | 'preise' | 'liefertage'>, bisher: DauerPlan = {},
): { ok: true; wert: Pick<Dauer, 'plan' | 'pause'> } | { ok: false; grund: DauerFehler; produkte?: string[] } {
  const d = objekt(roh)
  const pause = pausenzeit(d.pause)
  if (pause === undefined) return { ok: false, grund: 'pause-ungueltig' }
  const plan: DauerPlan = {}
  for (const [ort, tageRoh] of Object.entries(objekt(d.plan))) {
    if (!f.orte.some((o) => o.id === ort)) return { ok: false, grund: 'eingabe-ungueltig' }
    const tage: Partial<Record<Wochentag, Warenkorb>> = {}
    for (const [w, korbRoh] of Object.entries(objekt(tageRoh))) {
      if (!/^[0-6]$/.test(w)) return { ok: false, grund: 'eingabe-ungueltig' }
      if (Object.values(objekt(korbRoh)).every((n) => n === 0)) continue
      const korb = pruefeKorb(korbRoh, MAX_MENGE_FIRMA)
      if (!korb) return { ok: false, grund: 'eingabe-ungueltig' }
      // Ein Wochentag, an dem die Firma nicht (mehr) beliefert wird, fällt weg, statt das Speichern zu verhindern.
      if (f.liefertage.includes(Number(w) as Wochentag)) tage[Number(w) as Wochentag] = korb
    }
    if (Object.keys(tage).length) plan[ort] = tage
  }
  const alte = produkteIm(bisher)
  const fehlend = [...produkteIm(plan)].filter((pid) => !alte.has(pid) && !f.preise.some((p) => p.produktId === pid))
  if (fehlend.length) return { ok: false, grund: 'produkt-fehlt', produkte: fehlend }
  // Die Höchstmenge gilt je Tag über alle Orte; lieber beim Speichern sagen als jede Woche still kürzen.
  const zuViel = f.preise.filter((p) => p.hoechstens !== null && WOCHE.some((w) => stueckAm(plan, w, p.produktId) > p.hoechstens!)).map((p) => p.produktId)
  if (zuViel.length) return { ok: false, grund: 'zu-wenig', produkte: zuViel }
  return { ok: true, wert: { plan, pause } }
}

const stueckAm = (plan: DauerPlan, w: Wochentag, pid: string) => Object.values(plan).reduce((s, tage) => s + (tage[w]?.[pid] ?? 0), 0)

/** Der gespeicherte Plan zum Rechnen und Anzeigen; Kaputtes fällt weg. */
export function bereinigeDauer(roh: unknown): Dauer {
  const d = objekt(roh)
  const plan: DauerPlan = {}
  for (const [ort, tageRoh] of Object.entries(objekt(d.plan))) {
    if (!ORT_ID_MUSTER.test(ort)) continue
    const tage: Partial<Record<Wochentag, Warenkorb>> = {}
    for (const w of WOCHE) {
      const korb = pruefeKorb(objekt(tageRoh)[String(w)], MAX_MENGE_FIRMA)
      if (korb) tage[w] = korb
    }
    if (Object.keys(tage).length) plan[ort] = tage
  }
  return {
    plan, pause: pausenzeit(d.pause) ?? null,
    namen: Object.fromEntries(Object.entries(objekt(d.namen)).filter((x): x is [string, string] => typeof x[1] === 'string')),
  }
}

/** Was laut Plan an diesem Tag an diesen Ort kommen soll; leer heißt nichts. */
export function planFuer(d: Pick<Dauer, 'plan' | 'pause'>, ort: string, tag: Date): Warenkorb {
  const t = tagSchluessel(tag)
  if (d.pause && d.pause.von <= t && t <= d.pause.bis) return {}
  return d.plan[ort]?.[tag.getDay() as Wochentag] ?? {}
}

/** Der Plan eines Orts zum Vorlesen: Tage mit gleichem Korb zusammen, in der Reihenfolge der Woche. */
export function planZeilen(tage: DauerPlan[string] | undefined): { tage: Wochentag[]; korb: Warenkorb }[] {
  const zeilen: { tage: Wochentag[]; korb: Warenkorb; schluessel: string }[] = []
  for (const w of WOCHE) {
    if (!tage?.[w]) continue
    // Feste Reihenfolge: Sonst stünde in einer Zeile die Semmel vorn und in der nächsten das Weckerl.
    const korb = Object.fromEntries(Object.entries(tage[w]).sort(([a], [b]) => a.localeCompare(b)))
    const schluessel = JSON.stringify(korb)
    const gleich = zeilen.find((z) => z.schluessel === schluessel)
    if (gleich) gleich.tage.push(w)
    else zeilen.push({ tage: [w], korb, schluessel })
  }
  return zeilen.map(({ tage: t, korb }) => ({ tage: t, korb }))
}
