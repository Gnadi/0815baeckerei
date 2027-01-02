import type { Benachrichtigung } from '../shared/bestellung'
import type { Tour } from '../lib/touren'
import type { Mitgliedschaft } from '../shared/rechte'
import type { Kanaele } from '../shared/kanaele'
import type { Kontakt } from '../shared/neueBaeckerei'
import type { Einstellungen } from '../shared/typen'

// Die Stammdaten einer Bäckerei aus `baeckereien/{id}`, wie die Verwaltung sie zeigt.
// Wie pruefeSeite: Firestore-Daten sind nicht getippt, also bekommen fehlende Felder Standardwerte.

export interface Stammdaten {
  name: string
  ort: string
  sprache: 'de' | 'en'
  gruss: string
  unterschrift: string
  ueberUns: string
}

/** Pfade in Storage (Logo, App-Symbol) und Akzentfarbe, wie gespeichert (nicht abgedunkelt). */
export interface Auftritt {
  logo: string | null
  farbe: string | null
  symbol: string | null
}

export interface VerwalteteBaeckerei {
  id: string
  slug: string
  stammdaten: Stammdaten
  einstellungen: Einstellungen
  benachrichtigung: Benachrichtigung
  kontakt: Kontakt
  /** Logo als Pfad in Storage und Akzentfarbe, wie gespeichert (nicht abgedunkelt). */
  auftritt: Auftritt
  /** Eigene Kanäle (Links); leer, wo es keinen gibt. */
  kanaele: Kanaele
  /** Feste Zustelltouren; leer, wenn alles eine Runde ist. */
  touren: Tour[]
  /** Ob die App die Reihenfolge der Halte berechnet (Standard) oder die der Straßen in den Touren gilt. */
  routeBerechnen: boolean
  /** Wie oft die Adresse in den letzten zwölf Monaten geändert wurde. */
  adressWechsel: number
  /** Rolle und Rechte des angemeldeten Kontos bei dieser Bäckerei. */
  mitgliedschaft: Mitgliedschaft
  /** Produkte, die gerade auf dem Zettel stehen (aus der öffentlichen Seite). */
  produktAnzahl: number
}

const text = (v: unknown) => (typeof v === 'string' ? v : '')

export function pruefeStammdaten(roh: unknown): Stammdaten {
  const d = (typeof roh === 'object' && roh !== null ? roh : {}) as Record<string, unknown>
  return {
    name: text(d.name),
    ort: text(d.ort),
    sprache: d.sprache === 'en' ? 'en' : 'de',
    gruss: text(d.gruss),
    unterschrift: text(d.unterschrift),
    ueberUns: text(d.ueberUns),
  }
}

export function pruefeBenachrichtigung(roh: unknown): Benachrichtigung {
  const d = (typeof roh === 'object' && roh !== null ? roh : {}) as Record<string, unknown>
  return { email: text(d.email), bestellungen: d.bestellungen === true }
}
