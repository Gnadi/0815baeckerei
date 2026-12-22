import type { Firestore, Query } from 'firebase-admin/firestore'
import { LOESCHFRISTEN } from '../../src/shared/fristen'
import { tagSchluessel, wandzeit } from '../../src/shared/zeit'
import { ABOS, BESTELLUNGEN } from './bestellung'
import { MAIL } from './mail'
import { EINLADUNGEN } from './team'

// Löschfristen für personenbezogene Daten (DSGVO: nicht länger speichern als nötig). Bestellungen
// tragen Name, E-Mail und Adresse der Kundschaft; nach der Frist werden sie gelöscht. Was die
// Bäckerei für Steuer und Buchhaltung braucht, steht in ihrer Kasse, nicht hier.
// Läuft in der regelmäßigen Function; jede Runde höchstens STAPEL je Art, der Rest folgt.
// Wie die anderen Module: Firestore kommt als Parameter (tests/emulator/).

export interface Fristen {
  /** Bestellungen: Monate nach dem Liefertag. */
  bestellungenMonate: number
  /** Gekündigte Abos: Monate nach der Kündigung. */
  abosMonate: number
  /** Einladungen: Tage nach ihrem Ablauf. */
  einladungenTage: number
}

export const STANDARD_FRISTEN: Fristen = LOESCHFRISTEN
const STAPEL = 400
/** Verschickte E-Mails: 30 Tage, genug um Zustellprobleme nachzusehen. */
export const MAIL_TAGE = 30

async function loesche(db: Firestore, q: Query): Promise<number> {
  const treffer = await q.limit(STAPEL).get()
  if (treffer.empty) return 0
  const batch = db.batch()
  treffer.docs.forEach((d) => batch.delete(d.ref))
  await batch.commit()
  return treffer.size
}

export async function raeumeAuf(db: Firestore, jetzt = new Date(), f: Fristen = STANDARD_FRISTEN) {
  // Liefertage sind Wiener Kalendertage ("2026-11-29"); verglichen wird als Text.
  const grenzeTag = wandzeit(jetzt)
  grenzeTag.setMonth(grenzeTag.getMonth() - f.bestellungenMonate)
  const grenzeAbo = new Date(jetzt)
  grenzeAbo.setMonth(grenzeAbo.getMonth() - f.abosMonate)
  const grenzeEinladung = new Date(jetzt.getTime() - f.einladungenTage * 86_400_000)
  const grenzeMail = new Date(jetzt.getTime() - MAIL_TAGE * 86_400_000)

  return {
    bestellungen: await loesche(db, db.collection(BESTELLUNGEN).where('liefertag', '<', tagSchluessel(grenzeTag))),
    abos: await loesche(db, db.collection(ABOS).where('gekuendigtAm', '<=', grenzeAbo)),
    // Nie bestätigte Abos vom Zettel (Double-Opt-In): Nach ABO_BESTAETIGEN_TAGE hat niemand mehr darauf
    // reagiert, die Adresse gehört womöglich gar nicht der Person, die bestellt hat.
    unbestaetigt: await loesche(db, db.collection(ABOS).where('verfaelltAm', '<=', jetzt)),
    einladungen: await loesche(db, db.collection(EINLADUNGEN).where('ablauf', '<=', grenzeEinladung)),
    // Verschickte E-Mails: `versende` (versand.ts) trägt delivery.endTime ein, bei Erfolg und
    // nach dem letzten Fehlversuch. Was noch nicht verschickt ist, bleibt liegen, damit nichts verloren geht.
    mails: await loesche(db, db.collection(MAIL).where('delivery.endTime', '<=', grenzeMail)),
    // Was nach der Frist noch immer nicht verschickt ist, wird es auch nicht mehr; ohne das blieben E-Mails,
    // für die der Trigger nie lief, für immer liegen.
    liegengeblieben: await loesche(db, db.collection(MAIL).where('erstelltAm', '<=', grenzeMail)),
  }
}
