import { useCallback, useEffect, useState } from 'react'
import { beobachteKonto, pruefeBestaetigung, type Konto } from '../services/konto'

/**
 * Das angemeldete Konto: undefined solange Firebase noch nachsieht, null ohne Anmeldung.
 * `bestaetigungPruefen` ist nötig, weil Firebase keine Änderung meldet, wenn die E-Mail
 * in einem anderen Tab bestätigt wurde.
 */
export function useKonto() {
  const [konto, setKonto] = useState<Konto | null | undefined>(undefined)
  useEffect(() => beobachteKonto(setKonto), [])
  const bestaetigungPruefen = useCallback(async () => {
    const ok = await pruefeBestaetigung()
    if (ok) setKonto((k) => (k ? { ...k, bestaetigt: true } : k))
    return ok
  }, [])
  return { konto, bestaetigungPruefen }
}

/** Die Adresse, auf die Links in Firebase-E-Mails zurückführen: immer die Hauptdomain. */
export function plattformSeite(pfad: string, plattform: string): string {
  return new URL(pfad, new URL(plattform, window.location.href)).href
}
