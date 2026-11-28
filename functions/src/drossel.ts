import { createHash } from 'node:crypto'
import type { Firestore } from 'firebase-admin/firestore'

// Eine einfache Drossel gegen Missbrauch der Aufrufe ohne Anmeldung (Bestellen) und gegen
// Massen-E-Mails (Einladungen): höchstens `grenze` Vorgänge je `fenster` und Schlüssel.
// Der Schlüssel (z. B. eine IP-Adresse) wird nur gehasht gespeichert. Die Dokumente tragen
// `ablauf`; eine TTL-Richtlinie auf diesem Feld (siehe README) räumt sie in Firestore weg.
// Wie die anderen Module: Firestore kommt als Parameter (tests/emulator/).

export const DROSSEL = 'drossel'

export interface Grenze {
  /** Wofür, damit sich verschiedene Drosseln nicht zählen: 'bestellen', 'einladen' … */
  art: string
  grenze: number
  fensterMs: number
}

export const GRENZEN = {
  /** Bestellungen je IP-Adresse; ein Haushalt oder Büro bestellt nicht öfter. */
  bestellenJeIp: { art: 'bestellen-ip', grenze: 20, fensterMs: 60 * 60_000 },
  /** Einladungs-E-Mails je Konto und Tag. */
  einladenJeKonto: { art: 'einladen', grenze: 30, fensterMs: 24 * 60 * 60_000 },
} satisfies Record<string, Grenze>

/** Zählt einen Vorgang; false, wenn die Grenze im laufenden Fenster schon erreicht ist. */
export async function drossle(db: Firestore, g: Grenze, schluessel: string, jetzt = new Date()): Promise<boolean> {
  const id = createHash('sha256').update(`${g.art}:${schluessel}`).digest('hex')
  const ref = db.collection(DROSSEL).doc(id)
  return db.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data()
    const seit = d?.seit?.toDate?.() as Date | undefined
    const laeuft = seit && jetzt.getTime() - seit.getTime() < g.fensterMs
    const anzahl = laeuft ? Number(d?.anzahl ?? 0) : 0
    if (anzahl >= g.grenze) return false
    const beginn = laeuft ? seit : jetzt
    tx.set(ref, { anzahl: anzahl + 1, seit: beginn, ablauf: new Date(beginn.getTime() + g.fensterMs) })
    return true
  })
}
