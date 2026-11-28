// Regeln für das Ändern der Adresse einer Bäckerei – gemeinsam für die Function
// (functions/src/adresse.ts) und das Formular in der Verwaltung.

/** So oft im Jahr darf eine Bäckerei ihre Adresse ändern; jede alte Adresse bleibt ein Jahr belegt. */
export const ADRESS_WECHSEL = 3
/** So lange leitet eine alte Adresse weiter (zwölf Monate). */
export const WEITERLEITUNG_TAGE = 365

const JAHR = 365 * 86_400_000

/** Die Wechsel der letzten zwölf Monate. Firestore liefert Timestamps, Tests Dates. */
export function wechselImJahr(roh: unknown, jetzt: Date): Date[] {
  if (!Array.isArray(roh)) return []
  return roh
    .map((x) => (x instanceof Date ? x : typeof x?.toDate === 'function' ? (x.toDate() as Date) : null))
    .filter((x): x is Date => x !== null && jetzt.getTime() - x.getTime() < JAHR)
}
