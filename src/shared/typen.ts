import type { Kanaele } from './kanaele'
import type { Kontakt } from './neueBaeckerei'

// Datenformen, die Browser und Cloud Functions gemeinsam nutzen.
// Dieser Ordner importiert nichts aus React, Firebase oder dem Browser.

/** 0 = Sonntag … 6 = Samstag, wie Date.getDay(). */
export type Wochentag = 0 | 1 | 2 | 3 | 4 | 5 | 6

/** Die Zeichnungen in components/Gebaeck.tsx. Eine Bäckerei wählt pro Produkt eine davon. */
export const FORMEN = ['semmel', 'dinkel', 'brezel', 'flesserl', 'laib', 'zopf', 'linzer', 'schnecke'] as const
export type GebaeckForm = (typeof FORMEN)[number]

/**
 * Allergen-Kennbuchstaben nach österreichischer Allergeninformationsverordnung (A–R).
 * Die Namen stehen in den Übersetzungen (common: allergene.*).
 */
export const ALLERGENE = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'L', 'M', 'N', 'O', 'P', 'R'] as const
export type Allergen = (typeof ALLERGENE)[number]

export interface Produkt {
  id: string
  name: string
  /** Kurze Beschreibung, wie auf einem Zettel. In der Sprache der Bäckerei. */
  notiz: string
  /** Euro, brutto */
  preis: number
  form: GebaeckForm
  /** So viele Stück gibt es pro Liefertag höchstens. */
  kontingent: number
  allergene: Allergen[]
}

/** Ganze Tage von `von` bis einschließlich `bis`, als "2026-12-24". */
export interface Zeitraum {
  von: string
  bis: string
}

export interface Einstellungen {
  /** An diesen Wochentagen wird geliefert. */
  liefertage: Wochentag[]
  /** Bestellschluss: so viele Tage vor dem Liefertag, zu dieser Uhrzeit ("18:00"). */
  bestellschluss: { tageVorher: number; uhrzeit: string }
  /** Ab dann steht die Backstube am Liefertag („Backstube läuft“). */
  backbeginn: string
  /** Beginn jedes Lieferfensters ("6:30"), aufsteigend. */
  zeitfenster: string[]
  /** Länge eines Lieferfensters in Minuten. */
  fensterMinuten: number
  liefergebuehr: number
  /** Ab diesem Bestellwert ist die Zustellung gratis; null = nie. */
  gratisAb: number | null
  /** Höchstzahl an Bestellungen (Sackerl) pro Liefertag; 0 = nicht begrenzt. */
  kapazitaet: number
  /**
   * Ob der Zettel die Plätze als Sackerl zeigt („Platz in der Backstube“). Nur bei einer Begrenzung
   * sinnvoll. Fehlt das Feld (ältere Bäckereien), werden sie gezeigt.
   */
  plaetzeZeigen?: boolean
  /** Bezahlt wird immer an der Tür. Bar geht immer, Karte nur, wenn die Bäckerei ein Terminal mitnimmt. */
  kartenzahlung: boolean
  /** Postleitzahlen, die beliefert werden; optional zusätzlich eine Straßenliste. */
  liefergebiet: { plz: string[]; strassen: string[] }
  /** Wie viele kommende Liefertage man auf dem Zettel auswählen kann. */
  vorausTage: number
  /**
   * Feiertage und Urlaub: An diesen Tagen wird nicht geliefert, auch wenn der Wochentag passt.
   * Abos fallen an solchen Tagen mit einer E-Mail aus.
   */
  geschlossen: Zeitraum[]
}

/**
 * Was jede:r über eine Bäckerei lesen darf: `baeckereiSeiten/{id}` in Firestore.
 * Die Function seiteSpiegeln schreibt dieses Dokument aus einer Allowlist der
 * internen Bäckerei-Daten; nichts darin ist vertraulich.
 */
export interface BaeckereiSeite {
  id: string
  slug: string
  name: string
  ort: string
  /** Sprache der Inhalte (Produktnamen, Texte) – die Oberfläche folgt dem Browser. */
  sprache: 'de' | 'en'
  /** Notiz der Bäckerei oben am Zettel, solange bestellt werden kann. */
  gruss: string
  /** Unterschrift unter der Notiz, z. B. „eure Familie Huber“. */
  unterschrift: string
  /** „Wer backt hier?“ */
  ueberUns: string
  einstellungen: Einstellungen
  produkte: Produkt[]
  /** Impressum und Kontakt, oder null, solange nichts eingetragen ist. */
  kontakt: Kontakt | null
  /** Logo (öffentliche URL) und Akzentfarbe (lesbar gemacht), oder null. */
  logoUrl: string | null
  /** Quadratisches App-Symbol (PNG, 512 px) aus dem Logo, oder null. */
  symbolUrl: string | null
  farbe: string | null
  /** Eigene Kanäle (Links), leer, wo es keinen gibt. */
  kanaele: Kanaele
}

export type Warenkorb = Record<string, number>

/** Wie am Zettel bezahlt wird: an der Tür. */
export type Zahlart = 'bar' | 'karte'
/** Wie eine gespeicherte Bestellung bezahlt wird. Auf Rechnung nur Geschäftskund:innen (firma.ts), nie vom Zettel. */
export type Zahlweise = Zahlart | 'rechnung'
