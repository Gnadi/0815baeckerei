import type { Lieferdaten } from './bestellung'
import type { Warenkorb, Wochentag, Zahlart } from './typen'

// Abos ohne Konto: Wer beim Bestellen „jeden … wieder“ anhakt, bekommt ein Abo, das die
// regelmäßige Function für jeden passenden Liefertag als Bestellung anlegt. Verwaltet wird
// es über einen Link mit Schlüssel (functions/src/abo.ts).

export type AboStatus = 'aktiv' | 'pausiert' | 'gekuendigt'

/** Was die Kundschaft über ihr Abo sieht (Function aboAnsehen). */
export interface AboAnsicht {
  baeckereiName: string
  wochentag: Wochentag
  status: AboStatus
  /** "2026-12-20" – bis einschließlich dieses Liefertags pausiert */
  pausiertBis: string | null
  positionen: { id: string; name: string; menge: number }[]
  zeit: string
  hinweis: string
  erinnern: boolean
  zahlung: Zahlart
  name: string
  adresse: Pick<Lieferdaten, 'strasse' | 'hausnummer' | 'stock' | 'plz'>
  /** Schon angelegte Bestellungen aus dem Abo, die noch kommen. */
  kommende: { liefertag: string; nummer: string; status: string }[]
}

export type AboAktion =
  | { art: 'pausieren'; bis: string }
  | { art: 'fortsetzen' }
  | { art: 'kuendigen' }
  | { art: 'aendern'; korb: Warenkorb; zeit: string; hinweis: string; erinnern: boolean }

/** Höchstens so viele gültige Abo-Links gleichzeitig (jede Abo-E-Mail bringt einen neuen). */
export const MAX_ABO_SCHLUESSEL = 10
