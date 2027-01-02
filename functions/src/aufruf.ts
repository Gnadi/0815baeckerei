import { ipBereich } from './drossel'
import type { BildFehler } from './fotos'
import type { Anrufer } from './team'

/**
 * Die Fehlercodes der Callables, wie `FunctionsErrorCode` in firebase-functions. Hier ausgeschrieben, weil die Tests
 * (und mit ihnen `tsc -b` beim Build auf Vercel) dieses Modul ohne functions/node_modules prüfen; index.ts übergibt
 * die Codes an `HttpsError`, dort prüft der Compiler, dass beide Listen zusammenpassen.
 */
export type FunctionsErrorCode =
  | 'ok' | 'cancelled' | 'unknown' | 'invalid-argument' | 'deadline-exceeded' | 'not-found' | 'already-exists'
  | 'permission-denied' | 'resource-exhausted' | 'failed-precondition' | 'aborted' | 'out-of-range'
  | 'unimplemented' | 'internal' | 'unavailable' | 'data-loss' | 'unauthenticated'

// Der Kleber zwischen den Callables in index.ts und der Logik der Module: wer anruft, von welcher Adresse, und
// welcher Code zu welchem Grund gehört. Hier statt in index.ts, damit Tests ihn ohne firebase-admin prüfen können
// (tests/emulator/aufruf.test.ts). Die Oberfläche liest den Grund aus der Nachricht (src/services/fehlergrund.ts),
// der Code entscheidet, ob das SDK nochmal versucht und wie es in den Logs zählt.

/**
 * Die IP-Adresse für die Drossel. Cloud Functions laufen hinter dem Google-Load-Balancer, der
 * die Adresse des Gegenübers als letzten Eintrag an X-Forwarded-For anhängt; frühere Einträge
 * könnte der Aufrufer selbst schicken, deshalb zählt nur der letzte.
 */
export function ipVon(req: { ip?: string; headers: Record<string, string | string[] | undefined> }): string {
  const kette = String(req.headers['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  return ipBereich(kette.at(-1) ?? req.ip ?? 'unbekannt')
}

export const BESTELL_CODES: Record<string, FunctionsErrorCode> = {
  'eingabe-ungueltig': 'invalid-argument',
  'korb-leer': 'invalid-argument',
  'zahlung-ungueltig': 'invalid-argument',
  'zeit-ungueltig': 'invalid-argument',
  'baeckerei-fehlt': 'not-found',
  'produkt-fehlt': 'failed-precondition',
  'tag-nicht-bestellbar': 'failed-precondition',
  'zu-spaet': 'failed-precondition',
  'nicht-gefunden': 'not-found',
  voll: 'resource-exhausted',
  'abo-schon-da': 'already-exists',
  'zu-wenig': 'resource-exhausted',
  'zu-viele-bestellungen': 'resource-exhausted',
  gedrosselt: 'resource-exhausted',
  pausiert: 'failed-precondition',
  'tag-storniert': 'failed-precondition',
  'nicht-bereit': 'failed-precondition',
  'pause-ungueltig': 'invalid-argument',
  'nicht-erlaubt': 'permission-denied',
}

export const TEAM_CODES: Record<string, FunctionsErrorCode> = {
  'nicht-erlaubt': 'permission-denied',
  'eingabe-ungueltig': 'invalid-argument',
  'zu-viele-einladungen': 'resource-exhausted',
  'schon-im-team': 'already-exists',
  'einladung-ungueltig': 'failed-precondition',
  'falsche-email': 'permission-denied',
  'email-nicht-bestaetigt': 'failed-precondition',
  'letzte-inhaberin': 'failed-precondition',
  'bestaetigung-falsch': 'invalid-argument',
  'nicht-gefunden': 'not-found',
  'adresse-ungueltig': 'invalid-argument',
  'adresse-reserviert': 'invalid-argument',
  'adresse-vergeben': 'already-exists',
  'gleiche-adresse': 'invalid-argument',
  'zu-oft': 'resource-exhausted',
  'noch-offen': 'failed-precondition',
}

/** Geschäftskund:innen verwalten (firmen.ts). Die Gründe „firma-…“ sind Angaben im Formular, also ungültige Eingaben. */
export const FIRMEN_CODES: Record<string, FunctionsErrorCode> = {
  'nicht-erlaubt': 'permission-denied',
  'nicht-gefunden': 'not-found',
  'zu-viele-firmen': 'resource-exhausted',
  gedrosselt: 'resource-exhausted',
}

export const BILD_CODES: Record<BildFehler, FunctionsErrorCode> = {
  ungueltig: 'invalid-argument', 'kein-mitglied': 'permission-denied', 'nicht-gefunden': 'not-found',
  'kein-jpeg': 'invalid-argument', 'zu-gross': 'invalid-argument', voll: 'resource-exhausted',
}

/** Wer ruft auf, aus dem geprüften Token; `null` ohne Anmeldung. */
export function anruferAus(auth: { uid: string; token: { email?: unknown; email_verified?: unknown } } | undefined): Anrufer | null {
  if (!auth) return null
  return { uid: auth.uid, email: String(auth.token.email ?? ''), bestaetigt: auth.token.email_verified === true }
}

/**
 * Stornieren und Abo-Aktionen: Was nicht gefunden wird (falscher Schlüssel, fremde Bäckerei), ist not-found;
 * alles andere (zu spät, schon gekündigt, Eingabe) eine Vorbedingung, die nicht stimmt.
 */
export const AKTION_CODES: Record<string, FunctionsErrorCode> = { 'nicht-gefunden': 'not-found' }

/** Eine Bäckerei anlegen: Adresse oder eigene Bäckerei schon da; alles andere ist eine ungültige Angabe. */
export const ANLEGEN_CODES: Record<string, FunctionsErrorCode> = { 'adresse-vergeben': 'already-exists', 'schon-eine-baeckerei': 'already-exists' }

/** Der Code zu einem Grund; was keine eigene Zuordnung hat, bekommt `sonst`. */
export const codeFuer = (tabelle: Record<string, FunctionsErrorCode>, grund: string, sonst: FunctionsErrorCode = 'invalid-argument'): FunctionsErrorCode =>
  tabelle[grund] ?? sonst
