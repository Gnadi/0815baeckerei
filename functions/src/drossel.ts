import { createHmac, randomBytes } from 'node:crypto'
import type { Firestore } from 'firebase-admin/firestore'

// Eine einfache Drossel gegen Missbrauch der Aufrufe ohne Anmeldung (Bestellen) und gegen
// Massen-E-Mails (Einladungen): höchstens `grenze` Vorgänge je `fenster` und Schlüssel.
// Der Schlüssel (z. B. eine IP-Adresse) wird nur als HMAC mit einem geheimen Salz gespeichert: Ein
// einfacher SHA-256 über alle IPv4-Adressen ließe sich in Sekunden zurückrechnen. Die Dokumente tragen
// `ablauf`; die TTL-Richtlinie aus firestore.indexes.json räumt sie in Firestore weg.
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
  /**
   * Von der Bäckerei eingetragene Bestellungen mit E-Mail, je Konto und Tag. Jede verschickt eine
   * Bestätigung an eine frei gewählte Adresse mit Texten, die die Bäckerei bestimmt (Name, Produkte):
   * Ohne Grenze ließe sich eine kostenlose Bäckerei als Versandweg für Spam und Phishing benutzen.
   * Telefonbestellungen ohne E-Mail zählen nicht.
   */
  eintragenJeKonto: { art: 'eintragen', grenze: 60, fensterMs: 24 * 60 * 60_000 },
  /** Stornos durch die Bäckerei je Konto und Tag – auch jedes davon ist eine E-Mail an die Kundschaft. */
  stornierenJeKonto: { art: 'stornieren', grenze: 60, fensterMs: 24 * 60 * 60_000 },
  /** Bestellen und Ändern hinter dem Link einer Firma, je IP-Adresse. Mehr als am Zettel: Ein Hotel füllt an einem Abend eine ganze Woche aus. */
  firmaBestellenJeIp: { art: 'firma-bestellen-ip', grenze: 120, fensterMs: 60 * 60_000 },
  /** Dasselbe je Firma und Tag: Jede Bestellung ist eine E-Mail an sie. Reicht für 20 Orte und zehn Tage auf einmal. */
  firmaBestellenJeFirma: { art: 'firma-bestellen', grenze: 250, fensterMs: 24 * 60 * 60_000 },
  /**
   * Firmen anlegen, ändern und ihren Link erneuern, je Konto und Tag. Die E-Mail-Adresse einer Firma wählt die
   * Bäckerei frei: Ohne Grenze ließen sich darüber beliebig viele Fremde anschreiben (wie bei eintragenJeKonto).
   */
  firmenJeKonto: { art: 'firmen', grenze: 100, fensterMs: 24 * 60 * 60_000 },
} satisfies Record<string, Grenze>

/**
 * Der Schlüssel für die Drossel aus einer IP-Adresse. IPv6-Anschlüsse bekommen meist ein ganzes
 * /64-Netz; wer darin für jede Anfrage eine neue Adresse nimmt, käme sonst unbegrenzt durch.
 * Deshalb zählt bei IPv6 das /64-Präfix, bei IPv4 die Adresse.
 */
export function ipBereich(ip: string): string {
  const roh = ip.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '')
  // IPv4 in IPv6 („::ffff:203.0.113.7“) ist eine IPv4-Adresse.
  const v4 = /^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/.exec(roh)
  if (v4) return v4[1]
  if (!roh.includes(':')) return roh
  const [links, rechts = ''] = roh.split('::')
  const vorne = links ? links.split(':') : []
  const hinten = roh.includes('::') && rechts ? rechts.split(':') : []
  const fehlend = roh.includes('::') ? Math.max(0, 8 - vorne.length - hinten.length) : 0
  const gruppen = [...vorne, ...Array<string>(fehlend).fill('0'), ...hinten]
  return `${gruppen.slice(0, 4).map((g) => (g.replace(/^0+(?=.)/, '') || '0')).join(':')}::/64`
}

/** Das Salz liegt in `intern/drossel` (für den Browser zu) und entsteht beim ersten Gebrauch. */
const salze = new WeakMap<Firestore, Promise<string>>()
function salz(db: Firestore): Promise<string> {
  let s = salze.get(db)
  if (!s) {
    const ref = db.collection('intern').doc('drossel')
    s = db.runTransaction(async (tx) => {
      const d = (await tx.get(ref)).data()
      if (typeof d?.salz === 'string' && d.salz.length >= 32) return d.salz as string
      const neu = randomBytes(32).toString('hex')
      tx.set(ref, { salz: neu })
      return neu
    })
    // Schlägt das Lesen fehl, beim nächsten Aufruf neu versuchen, statt den Fehler zu behalten.
    s.catch(() => salze.delete(db))
    salze.set(db, s)
  }
  return s
}

/** Zählt einen Vorgang; false, wenn die Grenze im laufenden Fenster schon erreicht ist. */
export async function drossle(db: Firestore, g: Grenze, schluessel: string, jetzt = new Date()): Promise<boolean> {
  const id = createHmac('sha256', await salz(db)).update(`${g.art}:${schluessel}`).digest('hex')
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
