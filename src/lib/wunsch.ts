import { istReserviert, istSlug } from '../shared/subdomain'

// Name und Adresse, die jemand auf der Startseite geprüft hat, bis zur Registrierung. Im
// localStorage, nicht in der URL oder im sessionStorage: Dazwischen liegt die Bestätigungs-E-Mail,
// und deren Link öffnet oft einen neuen Tab. Nur ein Komfort – fehlt er, ist das Formular leer.

const SCHLUESSEL = 'semmelpost:wunsch'
const TAG = 86_400_000

export interface Wunsch {
  name: string
  slug: string
}

export function merkeWunsch(w: Wunsch) {
  try { window.localStorage.setItem(SCHLUESSEL, JSON.stringify({ ...w, zeit: Date.now() })) } catch { /* nur Komfort */ }
}

/** Der gemerkte Wunsch, wenn er gültig und nicht älter als eine Woche ist. */
export function leseWunsch(): Wunsch | null {
  try {
    const roh = JSON.parse(window.localStorage.getItem(SCHLUESSEL) ?? 'null') as Partial<Wunsch & { zeit: number }> | null
    if (!roh || typeof roh.slug !== 'string' || typeof roh.name !== 'string' || typeof roh.zeit !== 'number') return null
    if (Date.now() - roh.zeit > 7 * TAG || !istSlug(roh.slug) || istReserviert(roh.slug)) return null
    return { name: roh.name.slice(0, 80), slug: roh.slug }
  } catch {
    return null
  }
}

export function vergissWunsch() {
  try { window.localStorage.removeItem(SCHLUESSEL) } catch { /* nur Komfort */ }
}
