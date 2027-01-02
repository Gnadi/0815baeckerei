import { EMAIL_MUSTER } from './email'
import type { Einstellungen, Warenkorb, Zahlart } from './typen'

// Was der Zettel an die Function `bestellen` schickt, und wie beide Seiten es prüfen.
// Der Server rechnet Preise, Mengen und Termine selbst nach; hier geht es nur um die Form.

export interface Lieferdaten {
  name: string
  email: string
  telefon: string
  strasse: string
  hausnummer: string
  stock: string
  plz: string
  hinweis: string
  zeit: string
  zahlung: Zahlart
  abo: boolean
  /** Erinnerung am Vorabend per E-Mail; abwählbar. */
  erinnern: boolean
}

export interface BestellEingabe {
  slug: string
  /** "2026-11-29" */
  liefertag: string
  korb: Warenkorb
  daten: Lieferdaten
  sprache: 'de' | 'en'
  /**
   * Zufälliger Schlüssel dieses Absendens (32–64 Zeichen, im Browser erzeugt). Wird dieselbe Bestellung
   * nach einem Funkloch noch einmal geschickt, legt der Server keine zweite an, sondern meldet die erste.
   * Er wird zugleich der Schlüssel im Link der Bestellung – der Browser kennt ihn also auch dann, wenn
   * die erste Antwort nie ankam.
   */
  anfrage?: string
}

export const ANFRAGE_MUSTER = /^[A-Za-z0-9_-]{32,64}$/

export type BestellStatus = 'neu' | 'gepackt' | 'geliefert' | 'storniert'
/** Was die Bäckerei selbst setzen darf; Stornieren geht über die Function (gibt Plätze frei). */
export const STATUS_DER_BAECKEREI = ['neu', 'gepackt', 'geliefert'] as const satisfies readonly BestellStatus[]

export type BestellAblehnung =
  | 'eingabe-ungueltig' | 'korb-leer' | 'baeckerei-fehlt' | 'tag-nicht-bestellbar' | 'zeit-ungueltig'
  | 'zahlung-ungueltig' | 'produkt-fehlt' | 'zu-wenig' | 'voll' | 'zu-viele-bestellungen' | 'gedrosselt'
  | 'nicht-gefunden' | 'zu-spaet' | 'abo-schon-da' | 'nicht-erlaubt' | 'nicht-bereit' | 'pausiert' | 'tag-storniert'

/** Längen der Lieferdaten. Die Function prüft sie; firestore.rules schreibt Bestellungen nie selbst. */
export const GRENZEN_LIEFERDATEN = {
  name: [1, 80], email: [3, 120], telefon: [0, 40], strasse: [2, 80], hausnummer: [1, 15],
  stock: [0, 20], plz: [3, 10], hinweis: [0, 200],
} as const

/** Höchstmenge eines Gebäcks pro Bestellung – darüber ruft man besser an. */
export const MAX_MENGE = 100

/** Ein Warenkorb aus dem Browser: nur ganze Mengen von 1 bis `max`, Nullen fallen weg. */
export function pruefeKorb(roh: unknown, max = MAX_MENGE): Warenkorb | null {
  if (typeof roh !== 'object' || roh === null) return null
  const korb: Warenkorb = {}
  for (const [id, menge] of Object.entries(roh)) {
    if (typeof menge !== 'number' || !Number.isInteger(menge) || menge < 0 || menge > max || id.length > 100) return null
    if (menge > 0) korb[id] = menge
  }
  return Object.keys(korb).length ? korb : null
}

/** Was die Kundschaft an einer Bestellung bis zum Bestellschluss ändern darf. */
export interface BestellAenderung {
  korb: Warenkorb
  zeit: string
  hinweis: string
  erinnern: boolean
}


/**
 * Was die Bäckerei für Kund:innen einträgt, die anrufen oder im Geschäft bestellen. Wie eine
 * Bestellung vom Zettel, nur über die ID statt die Adresse – und die E-Mail darf fehlen.
 */
export interface EintragEingabe extends Omit<BestellEingabe, 'slug'> {
  baeckereiId: string
}

/**
 * Prüft die Form einer Bestellung und schneidet Leerzeichen ab. Ohne `emailPflicht` darf die
 * E-Mail leer sein (Eintrag durch die Bäckerei); ist eine da, muss sie stimmen.
 */
export function pruefeBestellEingabe(roh: unknown, { emailPflicht = true } = {}): { ok: true; wert: BestellEingabe } | { ok: false; grund: BestellAblehnung } {
  const d = (typeof roh === 'object' && roh !== null ? roh : {}) as Record<string, unknown>
  const l = (typeof d.daten === 'object' && d.daten !== null ? d.daten : {}) as Record<string, unknown>
  const korbRoh = (typeof d.korb === 'object' && d.korb !== null ? d.korb : {}) as Record<string, unknown>

  const daten = {} as Record<keyof typeof GRENZEN_LIEFERDATEN, string>
  for (const [feld, [min, max]] of Object.entries(GRENZEN_LIEFERDATEN) as [keyof typeof GRENZEN_LIEFERDATEN, readonly [number, number]][]) {
    const wert = typeof l[feld] === 'string' ? (l[feld] as string).trim() : ''
    const ohneEmail = feld === 'email' && !emailPflicht && wert === ''
    if (!ohneEmail && (wert.length < min || wert.length > max)) return { ok: false, grund: 'eingabe-ungueltig' }
    daten[feld] = wert
  }
  if ((emailPflicht || daten.email) && !EMAIL_MUSTER.test(daten.email)) return { ok: false, grund: 'eingabe-ungueltig' }
  if (typeof d.slug !== 'string' || typeof d.liefertag !== 'string' || typeof l.zeit !== 'string') return { ok: false, grund: 'eingabe-ungueltig' }
  if (d.anfrage !== undefined && (typeof d.anfrage !== 'string' || !ANFRAGE_MUSTER.test(d.anfrage))) return { ok: false, grund: 'eingabe-ungueltig' }
  if (l.zahlung !== 'bar' && l.zahlung !== 'karte') return { ok: false, grund: 'zahlung-ungueltig' }

  const korb = pruefeKorb(korbRoh)
  if (!korb) {
    const leer = Object.values(korbRoh).every((m) => m === 0)
    return { ok: false, grund: leer ? 'korb-leer' : 'eingabe-ungueltig' }
  }

  return {
    ok: true,
    wert: {
      slug: d.slug,
      liefertag: d.liefertag,
      korb,
      daten: { ...daten, zeit: l.zeit, zahlung: l.zahlung, abo: l.abo === true, erinnern: l.erinnern !== false },
      sprache: d.sprache === 'en' ? 'en' : 'de',
      ...(typeof d.anfrage === 'string' ? { anfrage: d.anfrage } : {}),
    },
  }
}

/** „Hauptstr.“ und „hauptstraße“ sind dieselbe Straße. */
export const normaleStrasse = (s: string) => s.trim().toLowerCase().replace(/str\.?(?=\s|$)/, 'straße')

/**
 * Liegt die Adresse im Liefergebiet? Kein Grund zum Ablehnen: Die Bestellung wird markiert,
 * und die Bäckerei entscheidet selbst. Ohne Straßenliste zählt nur die Postleitzahl.
 */
export function imGebiet(d: Pick<Lieferdaten, 'strasse' | 'plz'>, gebiet: Einstellungen['liefergebiet']): boolean {
  if (gebiet.plz.length > 0 && d.plz && !gebiet.plz.includes(d.plz.trim())) return false
  if (gebiet.strassen.length === 0) return true
  const s = normaleStrasse(d.strasse)
  return gebiet.strassen.some((r) => s.startsWith(normaleStrasse(r)))
}

/**
 * Das automatische Ausfüllen des Browsers schreibt „Hauptstraße 5“ oft ganz ins Straßenfeld. Steht am Ende eine
 * Hausnummer und ist das Nummernfeld leer, wird sie dorthin verschoben; sonst bleibt alles, wie es ist.
 */
export function trenneHausnummer(strasse: string, hausnummer: string): { strasse: string; hausnummer: string } {
  if (hausnummer.trim() !== '') return { strasse, hausnummer }
  const treffer = /^(.*?\D)\s+(\d+[a-zA-Z]?(?:\s*[/-]\s*\d+[a-zA-Z]?)*)\s*$/.exec(strasse.trim())
  if (!treffer || treffer[1].trim().length < 2) return { strasse, hausnummer }
  return { strasse: treffer[1].trim(), hausnummer: treffer[2].replace(/\s+/g, '') }
}

/** Was für einen Liefertag schon vergeben ist: Bestellungen (Sackerl) und Stück pro Produkt. */
export interface Belegung {
  bestellungen: number
  stueck: Record<string, number>
}

export const LEERE_BELEGUNG: Belegung = { bestellungen: 0, stueck: {} }

/** Was die Kundschaft über ihre Bestellung sieht (Function bestellungAnsehen) – ohne interne Felder. */
export interface BestellAnsicht {
  nummer: string
  baeckereiName: string
  liefertag: string
  zeit: string
  status: BestellStatus
  positionen: { id: string; name: string; preis: number; menge: number }[]
  zwischensumme: number
  lieferung: number
  gesamt: number
  zahlung: Zahlart
  name: string
  adresse: { strasse: string; hausnummer: string; stock: string; plz: string }
  hinweis: string
  /** "2026-11-27T18:00", Wanduhr der Bäckerei */
  bestellschluss: string
  /** Bis zum Bestellschluss und solange nichts gepackt ist: ändern und stornieren. */
  stornierbar: boolean
  erinnern: boolean
  /** Gehört zu einem Abo (Phase 5) – dann gibt es dort auch einen Link. */
  abo: boolean
  /** Länger als LINK_PERSONENDATEN_TAGE her: Name, Adresse und Hinweis sind leer. */
  ohnePersonendaten?: boolean
}

/** Benachrichtigungen der Bäckerei (in `baeckereien/{id}`). */
export interface Benachrichtigung {
  email: string
  /** E-Mail bei neuen, geänderten und von der Kundschaft stornierten Bestellungen. */
  bestellungen: boolean
}
