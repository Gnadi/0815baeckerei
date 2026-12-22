import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

// Schlüssel in Links (Bestellung, Abo, Einladung) und IDs aus Anfragen. Gebraucht von bestellung, abo und team;
// deshalb ein eigenes Modul statt im Bestell-Modul. Schlüssel werden nur als SHA-256-Hash gespeichert und
// zeitkonstant verglichen (AGENTS.md).

export const hash = (token: string) => createHash('sha256').update(token).digest('hex')
export const neuerSchluessel = () => randomBytes(24).toString('base64url')

/** Vergleich in konstanter Zeit, damit die Antwortzeit nichts über den richtigen Hash verrät. */
export function gleich(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** Dokument-IDs aus Anfragen: sonst wirft `doc('a/b')` und die Antwort wäre „internal“ statt „nicht gefunden“. */
export const istDokId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(v)
