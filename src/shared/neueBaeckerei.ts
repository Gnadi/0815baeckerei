import { istReserviert, istSlug } from './subdomain'
import type { Einstellungen } from './typen'

// Was eine Bäckerei bei der Registrierung angibt, und womit sie startet. Die Cloud Function
// prüft mit genau dieser Funktion; das Formular nutzt sie, um früh Bescheid zu geben.

/** Längen, die auch firestore.rules prüft (Stammdaten). Ändert sich hier etwas, dort mit. */
export const GRENZEN = { name: [2, 80], ort: [0, 80], gruss: [0, 500], unterschrift: [0, 80], ueberUns: [0, 2000] } as const

export interface NeueBaeckerei {
  name: string
  ort: string
  slug: string
  sprache: 'de' | 'en'
}

export type Ablehnung = 'name-ungueltig' | 'ort-ungueltig' | 'adresse-ungueltig' | 'adresse-reserviert' | 'sprache-ungueltig'

const laenge = (s: string, [min, max]: readonly [number, number]) => s.length >= min && s.length <= max

export function pruefeNeueBaeckerei(roh: unknown): { ok: true; wert: NeueBaeckerei } | { ok: false; grund: Ablehnung } {
  const d = (typeof roh === 'object' && roh !== null ? roh : {}) as Record<string, unknown>
  const name = typeof d.name === 'string' ? d.name.trim() : ''
  const ort = typeof d.ort === 'string' ? d.ort.trim() : ''
  const slug = typeof d.slug === 'string' ? d.slug.trim() : ''
  if (!laenge(name, GRENZEN.name)) return { ok: false, grund: 'name-ungueltig' }
  if (!laenge(ort, GRENZEN.ort)) return { ok: false, grund: 'ort-ungueltig' }
  if (!istSlug(slug)) return { ok: false, grund: 'adresse-ungueltig' }
  if (istReserviert(slug)) return { ok: false, grund: 'adresse-reserviert' }
  if (d.sprache !== 'de' && d.sprache !== 'en') return { ok: false, grund: 'sprache-ungueltig' }
  return { ok: true, wert: { name, ort, slug, sprache: d.sprache } }
}

/**
 * Damit startet eine neue Bäckerei: Lieferung am Wochenende, Bestellschluss am Vortag um 18 Uhr.
 * Ohne Sortiment ist der Zettel noch zu („richtet sich gerade ein“); das ändert die Bäckerei in Phase 2.
 */
export const STANDARD_EINSTELLUNGEN: Einstellungen = {
  liefertage: [6, 0],
  bestellschluss: { tageVorher: 1, uhrzeit: '18:00' },
  backbeginn: '3:00',
  zeitfenster: ['6:30', '7:00', '7:30', '8:00', '8:30'],
  fensterMinuten: 30,
  liefergebuehr: 2,
  gratisAb: 20,
  kapazitaet: 30,
  kartenzahlung: false,
  liefergebiet: { plz: [], strassen: [] },
  vorausTage: 4,
  geschlossen: [],
}

/**
 * Kontakt und Impressum einer Bäckerei (ECG § 5): öffentlich auf /impressum und in E-Mails.
 * Dieselben Grenzen prüft firestore.rules (gueltigerKontakt).
 */
export const GRENZEN_KONTAKT = {
  firma: 120, strasse: 100, plz: 10, ort: 80, telefon: 40, email: 120, uid: 20, firmenbuch: 40, behoerde: 200,
} as const

export type Kontakt = Record<keyof typeof GRENZEN_KONTAKT, string>

export const LEERER_KONTAKT: Kontakt = { firma: '', strasse: '', plz: '', ort: '', telefon: '', email: '', uid: '', firmenbuch: '', behoerde: '' }

const KONTAKT_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Welches Feld nicht passt, oder null. Leere Felder sind erlaubt; Pflicht ist erst beim Start. */
export function pruefeKontakt(k: Kontakt): keyof Kontakt | null {
  for (const [feld, max] of Object.entries(GRENZEN_KONTAKT) as [keyof Kontakt, number][]) {
    if (typeof k[feld] !== 'string' || k[feld].length > max) return feld
  }
  if (k.email && !KONTAKT_EMAIL.test(k.email)) return 'email'
  return null
}

/** Was ein Impressum mindestens braucht: wer, wo, wie erreichbar. */
export const kontaktVollstaendig = (k: Kontakt | null) =>
  !!k && !!k.firma.trim() && !!k.strasse.trim() && !!k.plz.trim() && !!k.ort.trim() && !!k.email.trim()
