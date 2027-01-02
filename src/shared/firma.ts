import { minuten, normalZeit, ZEIT_MUSTER } from './bereinigen'
import { pruefeKorb, type BestellStatus } from './bestellung'
import type { Dauer } from './dauer'
import { EMAIL_MUSTER } from './email'
import { naechsteLiefertage } from './liefertage'
import { MAX_PRODUKTE, GRENZEN_PRODUKT } from './pruefen'
import type { Allergen, Einstellungen, Warenkorb, Wochentag } from './typen'

// Geschäftskund:innen einer Bäckerei: Hotels, Cafés, Büros. Jede Firma hat ihre eigene Preisliste, ihre
// Lieferorte und Liefertage und zahlt auf Rechnung, die die Bäckerei selbst ausstellt. Bestellt wird unter
// /b2b/<firma> mit einem geheimen Link, ohne Konto. Nichts davon steht je auf dem öffentlichen Zettel.
// Browser und Functions prüfen mit demselben Code; schreiben dürfen `firmen/` nur die Functions.

export interface FirmenOrt {
  /** Bleibt beim Bearbeiten gleich: An ihm hängt, welche Bestellung zu welchem Ort gehört. */
  id: string
  /** „Frühstücksraum“, „Filiale Hafen“; Pflicht ab zwei Orten, damit man sie auseinanderhält. */
  name: string
  strasse: string
  hausnummer: string
  stock: string
  plz: string
  /** Ab wann geliefert wird ("5:30") – eigene Zeiten, unabhängig von den Lieferfenstern des Zettels. */
  zeit: string
  /** Was die Bäckerei beim Ausliefern wissen muss („Lieferanteneingang hinten“). */
  hinweis: string
}

export interface FirmenPreis {
  produktId: string
  /** Euro pro Stück, inklusive USt. wie überall in Semmelpost. */
  preis: number
  /** So viele Stück nimmt die Bäckerei je Liefertag höchstens an, über alle Orte zusammen; null = ohne Grenze. */
  hoechstens: number | null
}

export interface FirmenDaten {
  name: string
  uid: string
  ansprechperson: string
  email: string
  telefon: string
  /** Freitext, mehrzeilig: Name und Adresse, wie sie auf der Rechnung stehen sollen. */
  rechnungsadresse: string
  orte: FirmenOrt[]
  /** Nur diese Produkte kann die Firma bestellen. */
  preise: FirmenPreis[]
  liefertage: Wochentag[]
  bestellschluss: { tageVorher: number; uhrzeit: string }
  sprache: 'de' | 'en'
  /** Pausiert: Der Link zeigt noch die offenen Bestellungen, nimmt aber keine neuen an. */
  aktiv: boolean
}

export const GRENZEN_FIRMA = {
  name: [2, 80], uid: [0, 20], ansprechperson: [0, 80], email: [3, 120], telefon: [0, 40], rechnungsadresse: [0, 300],
} as const
export const GRENZEN_ORT = { name: [0, 60], strasse: [2, 80], hausnummer: [1, 15], stock: [0, 20], plz: [3, 10], hinweis: [0, 200] } as const

export const MAX_FIRMEN = 100
export const MAX_ORTE = 20
/** Höchstmenge eines Gebäcks pro Ort und Tag. Ein Hotel bestellt mehr als ein Haushalt (MAX_MENGE), aber nicht beliebig. */
export const MAX_MENGE_FIRMA = 2000
/** So viele kommende Liefertage kann eine Firma im Voraus bestellen. */
export const FIRMEN_TAGE = 10

export const ORT_ID_MUSTER = /^[a-z0-9]{4,20}$/

export type FirmenFehler =
  | 'firma-name' | 'firma-email' | 'firma-angaben' | 'firma-orte' | 'firma-ort' | 'firma-ortname' | 'firma-zeit'
  | 'firma-preise' | 'firma-tage' | 'firma-schluss'

const objekt = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {})
const liste = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const passt = (s: string, [min, max]: readonly [number, number]) => s.length >= min && s.length <= max
const istWochentag = (t: unknown): t is Wochentag => Number.isInteger(t) && (t as number) >= 0 && (t as number) <= 6

/** Prüft die Angaben zu einer Firma und gibt sie sauber zurück, oder sagt, was nicht passt. */
export function pruefeFirma(roh: unknown): { ok: true; wert: FirmenDaten } | { ok: false; grund: FirmenFehler } {
  const d = objekt(roh)
  const nein = (grund: FirmenFehler) => ({ ok: false as const, grund })
  const kopf = { name: text(d.name), uid: text(d.uid), ansprechperson: text(d.ansprechperson), email: text(d.email).toLowerCase(), telefon: text(d.telefon), rechnungsadresse: text(d.rechnungsadresse) }
  if (!passt(kopf.name, GRENZEN_FIRMA.name)) return nein('firma-name')
  // Ohne E-Mail käme weder der Link noch eine Bestätigung an.
  if (!passt(kopf.email, GRENZEN_FIRMA.email) || !EMAIL_MUSTER.test(kopf.email)) return nein('firma-email')
  for (const feld of ['uid', 'ansprechperson', 'telefon', 'rechnungsadresse'] as const) if (!passt(kopf[feld], GRENZEN_FIRMA[feld])) return nein('firma-angaben')

  const orteRoh = liste(d.orte)
  if (orteRoh.length < 1 || orteRoh.length > MAX_ORTE) return nein('firma-orte')
  const orte: FirmenOrt[] = []
  for (const r of orteRoh) {
    const o = objekt(r)
    const ort = { id: text(o.id), name: text(o.name), strasse: text(o.strasse), hausnummer: text(o.hausnummer), stock: text(o.stock), plz: text(o.plz), zeit: text(o.zeit), hinweis: text(o.hinweis) }
    if (!ORT_ID_MUSTER.test(ort.id) || orte.some((x) => x.id === ort.id)) return nein('firma-ort')
    for (const [feld, grenze] of Object.entries(GRENZEN_ORT) as [keyof typeof GRENZEN_ORT, readonly [number, number]][]) if (!passt(ort[feld], grenze)) return nein('firma-ort')
    if (!ZEIT_MUSTER.test(ort.zeit)) return nein('firma-zeit')
    orte.push({ ...ort, zeit: normalZeit(ort.zeit) })
  }
  if (orte.length > 1 && (orte.some((o) => !o.name) || new Set(orte.map((o) => o.name.toLowerCase())).size !== orte.length)) return nein('firma-ortname')

  const preiseRoh = liste(d.preise)
  if (preiseRoh.length < 1 || preiseRoh.length > MAX_PRODUKTE) return nein('firma-preise')
  const preise: FirmenPreis[] = []
  for (const r of preiseRoh) {
    const p = objekt(r)
    const id = text(p.produktId)
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(id) || preise.some((x) => x.produktId === id)) return nein('firma-preise')
    if (typeof p.preis !== 'number' || !Number.isFinite(p.preis) || p.preis < GRENZEN_PRODUKT.preis[0] || p.preis > GRENZEN_PRODUKT.preis[1]) return nein('firma-preise')
    const max = p.hoechstens ?? null
    if (max !== null && (typeof max !== 'number' || !Number.isInteger(max) || max < 1 || max > GRENZEN_PRODUKT.kontingent[1])) return nein('firma-preise')
    preise.push({ produktId: id, preis: Math.round(p.preis * 100) / 100, hoechstens: max })
  }

  const liefertage = liste(d.liefertage)
  if (liefertage.length < 1 || !liefertage.every(istWochentag) || new Set(liefertage).size !== liefertage.length) return nein('firma-tage')

  const s = objekt(d.bestellschluss)
  const uhrzeit = text(s.uhrzeit)
  if (!Number.isInteger(s.tageVorher) || (s.tageVorher as number) < 0 || (s.tageVorher as number) > 7 || !ZEIT_MUSTER.test(uhrzeit)) return nein('firma-schluss')
  // Am selben Tag bestellen geht nur, solange noch nirgends geliefert wird.
  if (s.tageVorher === 0 && orte.some((o) => minuten(uhrzeit) >= minuten(o.zeit))) return nein('firma-schluss')

  return {
    ok: true,
    wert: {
      ...kopf, orte, preise,
      liefertage: [...liefertage].sort((a, b) => a - b),
      bestellschluss: { tageVorher: s.tageVorher as number, uhrzeit: normalZeit(uhrzeit) },
      sprache: d.sprache === 'en' ? 'en' : 'de',
      aktiv: d.aktiv !== false,
    },
  }
}

/** Eine gespeicherte Firma zum Anzeigen: Fehlendes wird leer statt abzustürzen, Kaputtes in Listen fällt weg. */
export function bereinigeFirma(roh: unknown): FirmenDaten {
  const d = objekt(roh)
  const s = objekt(d.bestellschluss)
  return {
    name: text(d.name), uid: text(d.uid), ansprechperson: text(d.ansprechperson), email: text(d.email), telefon: text(d.telefon), rechnungsadresse: text(d.rechnungsadresse),
    orte: liste(d.orte).map(objekt).filter((o) => ORT_ID_MUSTER.test(text(o.id))).map((o) => ({
      id: text(o.id), name: text(o.name), strasse: text(o.strasse), hausnummer: text(o.hausnummer), stock: text(o.stock), plz: text(o.plz),
      zeit: ZEIT_MUSTER.test(text(o.zeit)) ? normalZeit(text(o.zeit)) : '6:00', hinweis: text(o.hinweis),
    })),
    preise: liste(d.preise).map(objekt).filter((p) => text(p.produktId) && typeof p.preis === 'number' && Number.isFinite(p.preis) && p.preis >= 0).map((p) => ({
      produktId: text(p.produktId), preis: p.preis as number, hoechstens: typeof p.hoechstens === 'number' ? p.hoechstens : null,
    })),
    liefertage: [...new Set(liste(d.liefertage).filter(istWochentag))],
    bestellschluss: {
      tageVorher: Number.isInteger(s.tageVorher) ? Math.min(7, Math.max(0, s.tageVorher as number)) : 1,
      uhrzeit: ZEIT_MUSTER.test(text(s.uhrzeit)) ? normalZeit(text(s.uhrzeit)) : '12:00',
    },
    sprache: d.sprache === 'en' ? 'en' : 'de',
    aktiv: d.aktiv !== false,
  }
}

/**
 * Die Einstellungen der Bäckerei, wie sie für diese Firma gelten: eigene Liefertage, eigener Bestellschluss.
 * Schließzeiten bleiben – ist die Backstube zu, bekommt auch das Hotel nichts.
 */
export const einstellungenFuer = (e: Einstellungen, f: Pick<FirmenDaten, 'liefertage' | 'bestellschluss'>): Einstellungen => ({
  ...e, liefertage: f.liefertage, bestellschluss: f.bestellschluss,
})

/** Die Liefertage, die eine Firma jetzt noch bestellen oder ändern kann. `jetzt` ist die Wanduhr. */
export const firmenTage = (jetzt: Date, e: Einstellungen, f: Pick<FirmenDaten, 'liefertage' | 'bestellschluss'>): Date[] =>
  naechsteLiefertage(jetzt, einstellungenFuer(e, f), FIRMEN_TAGE)

/** So heißt die Firma auf Liste, Tour und Packzettel: mit dem Ort, sobald er einen Namen hat. */
export const lieferName = (firma: string, ort: string) => (ort ? `${firma} – ${ort}` : firma)

export interface FirmenBestellEingabe {
  ort: string
  /** "2026-11-29" */
  liefertag: string
  /** Leer heißt: für diesen Ort und Tag doch nichts. */
  korb: Warenkorb
  hinweis: string
}

/** Die Form einer Firmenbestellung. Ob Preise, Tage und Mengen stimmen, prüft die Function gegen die Firma. */
export function pruefeFirmenBestellung(roh: unknown): FirmenBestellEingabe | null {
  const d = objekt(roh)
  const hinweis = text(d.hinweis)
  if (typeof d.ort !== 'string' || !ORT_ID_MUSTER.test(d.ort) || typeof d.liefertag !== 'string' || hinweis.length > GRENZEN_ORT.hinweis[1]) return null
  const korbRoh = objekt(d.korb)
  const leer = Object.values(korbRoh).every((n) => n === 0)
  const korb = leer ? {} : pruefeKorb(korbRoh, MAX_MENGE_FIRMA)
  return korb ? { ort: d.ort, liefertag: d.liefertag, korb, hinweis } : null
}

/** Ein Gebäck auf dem Bestellblatt der Firma, mit ihrem Preis. */
export interface FirmenProdukt {
  id: string
  name: string
  notiz: string
  preis: number
  hoechstens: number | null
  allergene: Allergen[]
}

export interface FirmenBestellung {
  ort: string
  /** Wohin, wie es in der Bestellung steht – der Ort kann inzwischen geändert oder gelöscht sein. */
  wohin: string
  liefertag: string
  zeit: string
  nummer: string
  status: BestellStatus
  storniertVon: 'kunde' | 'baeckerei' | null
  positionen: { id: string; name: string; preis: number; menge: number }[]
  gesamt: number
  hinweis: string
  /** Aus der Dauerbestellung, noch von niemandem geändert. */
  ausDauer: boolean
}

/** Was die Firma hinter ihrem Link sieht (Function firmaAnsehen). */
export interface FirmenAnsicht {
  baeckereiName: string
  name: string
  /** offen: kann bestellen · pausiert: von der Bäckerei angehalten · nicht-bereit: der Bäckerei fehlt ihr Impressum. */
  zustand: 'offen' | 'pausiert' | 'nicht-bereit'
  orte: Pick<FirmenOrt, 'id' | 'name' | 'strasse' | 'hausnummer' | 'stock' | 'plz' | 'zeit'>[]
  produkte: FirmenProdukt[]
  /** Bestellbare Liefertage mit ihrem Bestellschluss ("2026-11-28T12:00"). */
  tage: { tag: string; schluss: string }[]
  /** An diesen Wochentagen wird die Firma beliefert – die Spalten des Wochenplans. */
  liefertage: Wochentag[]
  dauer: Dauer
  /** Was im Wochenplan steht, aber gerade nicht zu haben ist. */
  fehlend: { id: string; name: string }[]
  /** Alles ab heute, auch was sich nicht mehr ändern lässt. */
  bestellungen: FirmenBestellung[]
  kontakt: { telefon: string; email: string } | null
  sprache: 'de' | 'en'
}
