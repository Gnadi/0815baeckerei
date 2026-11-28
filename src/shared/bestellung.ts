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
}

export interface BestellEingabe {
  slug: string
  /** "2026-11-29" */
  liefertag: string
  korb: Warenkorb
  daten: Lieferdaten
  sprache: 'de' | 'en'
}

export type BestellStatus = 'neu' | 'gepackt' | 'geliefert' | 'storniert'
/** Was die Bäckerei selbst setzen darf; Stornieren geht über die Function (gibt Plätze frei). */
export const STATUS_DER_BAECKEREI: BestellStatus[] = ['neu', 'gepackt', 'geliefert']

export type BestellAblehnung =
  | 'eingabe-ungueltig' | 'korb-leer' | 'baeckerei-fehlt' | 'tag-nicht-bestellbar' | 'zeit-ungueltig'
  | 'zahlung-ungueltig' | 'produkt-fehlt' | 'zu-wenig' | 'voll' | 'zu-viele-bestellungen'

/** Längen der Lieferdaten. Die Function prüft sie; firestore.rules schreibt Bestellungen nie selbst. */
export const GRENZEN_LIEFERDATEN = {
  name: [1, 80], email: [3, 120], telefon: [0, 40], strasse: [2, 80], hausnummer: [1, 15],
  stock: [0, 20], plz: [3, 10], hinweis: [0, 200],
} as const

/** Höchstmenge eines Gebäcks pro Bestellung – darüber ruft man besser an. */
export const MAX_MENGE = 100

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Prüft die Form einer Bestellung und schneidet Leerzeichen ab. */
export function pruefeBestellEingabe(roh: unknown): { ok: true; wert: BestellEingabe } | { ok: false; grund: BestellAblehnung } {
  const d = (typeof roh === 'object' && roh !== null ? roh : {}) as Record<string, unknown>
  const l = (typeof d.daten === 'object' && d.daten !== null ? d.daten : {}) as Record<string, unknown>
  const korbRoh = (typeof d.korb === 'object' && d.korb !== null ? d.korb : {}) as Record<string, unknown>

  const daten = {} as Record<keyof typeof GRENZEN_LIEFERDATEN, string>
  for (const [feld, [min, max]] of Object.entries(GRENZEN_LIEFERDATEN) as [keyof typeof GRENZEN_LIEFERDATEN, readonly [number, number]][]) {
    const wert = typeof l[feld] === 'string' ? (l[feld] as string).trim() : ''
    if (wert.length < min || wert.length > max) return { ok: false, grund: 'eingabe-ungueltig' }
    daten[feld] = wert
  }
  if (!EMAIL.test(daten.email)) return { ok: false, grund: 'eingabe-ungueltig' }
  if (typeof d.slug !== 'string' || typeof d.liefertag !== 'string' || typeof l.zeit !== 'string') return { ok: false, grund: 'eingabe-ungueltig' }
  if (l.zahlung !== 'bar' && l.zahlung !== 'karte') return { ok: false, grund: 'zahlung-ungueltig' }

  const korb: Warenkorb = {}
  for (const [id, menge] of Object.entries(korbRoh)) {
    if (typeof menge !== 'number' || !Number.isInteger(menge) || menge < 0 || menge > MAX_MENGE || id.length > 100) return { ok: false, grund: 'eingabe-ungueltig' }
    if (menge > 0) korb[id] = menge
  }
  if (Object.keys(korb).length === 0) return { ok: false, grund: 'korb-leer' }

  return {
    ok: true,
    wert: {
      slug: d.slug,
      liefertag: d.liefertag,
      korb,
      daten: { ...daten, zeit: l.zeit, zahlung: l.zahlung, abo: l.abo === true },
      sprache: d.sprache === 'en' ? 'en' : 'de',
    },
  }
}

const normal = (s: string) => s.trim().toLowerCase().replace(/str\.?(?=\s|$)/, 'straße')

/**
 * Liegt die Adresse im Liefergebiet? Kein Grund zum Ablehnen: Die Bestellung wird markiert,
 * und die Bäckerei entscheidet selbst. Ohne Straßenliste zählt nur die Postleitzahl.
 */
export function imGebiet(d: Pick<Lieferdaten, 'strasse' | 'plz'>, gebiet: Einstellungen['liefergebiet']): boolean {
  if (gebiet.plz.length > 0 && d.plz && !gebiet.plz.includes(d.plz.trim())) return false
  if (gebiet.strassen.length === 0) return true
  const s = normal(d.strasse)
  return gebiet.strassen.some((r) => s.startsWith(normal(r)))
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
  stornierbar: boolean
}
