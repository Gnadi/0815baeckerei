import type { Lieferdaten } from '../shared/bestellung'
import type { Warenkorb } from '../shared/typen'

// Der halb ausgefüllte Zettel überlebt das Wechseln zu Impressum oder Datenschutz und zurück
// (dabei baut React die Seite neu auf). Nach dem Abgeben bleibt der Abriss stehen, damit „Zurück“
// nicht auf einen leeren Zettel führt und zu einer zweiten Bestellung verleitet.
// sessionStorage statt localStorage: Der Entwurf gilt nur in diesem Tab und ist weg, sobald er zu
// ist – anders als „wie letztes Mal“ (lieferdaten.ts), das die Kundschaft ausdrücklich merken lässt.

export interface Abgegeben {
  nummer: string
  korb: Warenkorb
  daten: Lieferdaten
  /** Tagesschlüssel, z. B. "2026-12-05". */
  liefertag: string
  link?: string
}

export interface Entwurf {
  korb: Warenkorb
  daten: Partial<Lieferdaten>
  /** Der gewählte Liefertag als Tagesschlüssel; null heißt „der nächste“. */
  tag: string | null
  abgegeben?: Abgegeben
}

const schluessel = (slug: string) => `semmelpost:entwurf:${slug}`
/** Nach dieser Zeit beginnt ein neuer Zettel – der Entwurf von gestern früh hilft niemandem mehr. */
const HOECHSTENS_MS = 12 * 60 * 60 * 1000

const TEXT_FELDER = ['name', 'email', 'telefon', 'strasse', 'hausnummer', 'stock', 'plz', 'hinweis', 'zeit'] as const

/** Nur bekannte Felder mit passendem Typ: sessionStorage kann jeder im Tab beschreiben. */
function pruefeDaten(roh: unknown): Partial<Lieferdaten> {
  if (!roh || typeof roh !== 'object') return {}
  const r = roh as Record<string, unknown>
  const d: Partial<Lieferdaten> = {}
  for (const f of TEXT_FELDER) if (typeof r[f] === 'string') d[f] = (r[f] as string).slice(0, 500)
  if (r.zahlung === 'bar' || r.zahlung === 'karte') d.zahlung = r.zahlung
  if (typeof r.abo === 'boolean') d.abo = r.abo
  if (typeof r.erinnern === 'boolean') d.erinnern = r.erinnern
  return d
}

function pruefeKorb(roh: unknown): Warenkorb {
  const korb: Warenkorb = {}
  if (!roh || typeof roh !== 'object') return korb
  for (const [id, n] of Object.entries(roh)) if (typeof n === 'number' && Number.isInteger(n) && n > 0 && n < 1000) korb[id] = n
  return korb
}

const istTag = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)

export function liesEntwurf(slug: string, jetzt = Date.now()): Entwurf | null {
  try {
    const roh = JSON.parse(window.sessionStorage.getItem(schluessel(slug)) ?? 'null') as Record<string, unknown> | null
    if (!roh || typeof roh !== 'object' || typeof roh.zeit !== 'number' || jetzt - roh.zeit > HOECHSTENS_MS) return null
    const a = roh.abgegeben as Record<string, unknown> | undefined
    const abgegeben = a && typeof a.nummer === 'string' && istTag(a.liefertag)
      ? {
          nummer: a.nummer, korb: pruefeKorb(a.korb), daten: pruefeDaten(a.daten) as Lieferdaten, liefertag: a.liefertag,
          link: typeof a.link === 'string' && a.link.startsWith('/bestellung/') ? a.link : undefined,
        }
      : undefined
    return { korb: pruefeKorb(roh.korb), daten: pruefeDaten(roh.daten), tag: istTag(roh.tag) ? roh.tag : null, abgegeben }
  } catch {
    return null
  }
}

export function merkeEntwurf(slug: string, e: Entwurf, jetzt = Date.now()) {
  try { window.sessionStorage.setItem(schluessel(slug), JSON.stringify({ ...e, zeit: jetzt })) } catch { /* nur Komfort */ }
}
