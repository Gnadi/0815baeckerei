import { bestellschluss } from '../shared/liefertage'
import type { Warenkorb } from '../shared/typen'
import { DEMO_BAECKEREI } from './demoDaten'

export { DEMO_BAECKEREI }

/** Was für einen Liefertag schon vergeben ist: Bestellungen (Sackerl) und Stück pro Produkt. */
export interface Belegung {
  bestellungen: number
  stueck: Record<string, number>
}

export const LEERE_BELEGUNG: Belegung = { bestellungen: 0, stueck: {} }

// Anteil, den ein Produkt bis zum Bestellschluss erreicht – die Zimtschnecke ist am Ende aus.
const ENDSTAND: Record<string, number> = { semmel: 0.6, dinkel: 0.5, brezel: 0.85, flesserl: 0.4, bauernbrot: 0.65, zopf: 0.8, linzer: 0.55, zimt: 1 }

/**
 * Demo: die Belegung steigt in den zwei Tagen vor dem Bestellschluss von einem Viertel auf
 * den Endstand. Weiter entfernte Tage sind erst zu einem Fünftel vergeben (Abos).
 */
export function demoBelegung(liefertag: Date, jetzt: Date): Belegung {
  const e = DEMO_BAECKEREI.einstellungen
  const bisSchluss = (bestellschluss(liefertag, e).getTime() - jetzt.getTime()) / 3_600_000
  const fortschritt = bisSchluss > 48 ? 0.2 : 0.25 + 0.75 * (1 - Math.max(0, bisSchluss) / 48)
  const stueck: Record<string, number> = {}
  for (const p of DEMO_BAECKEREI.produkte) stueck[p.id] = Math.round(p.kontingent * (ENDSTAND[p.id] ?? 0.5) * fortschritt)
  return { bestellungen: Math.min(e.kapazitaet - 4, Math.round(e.kapazitaet * 0.88 * fortschritt)), stueck }
}

/** Demo: die Bestellung „wie letztes Mal“ einer Stammkundin. */
export const DEMO_LETZTES_MAL: Warenkorb = { semmel: 4, bauernbrot: 1, linzer: 2 }
