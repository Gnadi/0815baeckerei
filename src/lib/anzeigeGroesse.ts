// Wie groß Zettel und Verwaltung erscheinen. Das ist eine Vorliebe des Geräts (Bildschirm, Augen),
// nicht der Bäckerei und nicht der Person, deshalb liegt sie im localStorage und nicht in Firestore –
// so geht sie auch für Kund:innen ohne Konto. Die Größe steht als data-groesse am <html>-Element,
// die Stufen selbst stehen in styles.css.
export const GROESSEN = ['auto', 'klein', 'normal', 'gross', 'sehrGross'] as const
export type Groesse = (typeof GROESSEN)[number]

const SCHLUESSEL = 'semmelpost:anzeigeGroesse'
const zuhoerer = new Set<() => void>()
let aktuell: Groesse | null = null

export function istGroesse(wert: unknown): wert is Groesse {
  return typeof wert === 'string' && (GROESSEN as readonly string[]).includes(wert)
}

/** Nur im Browser aufrufen. */
export function anzeigeGroesse(): Groesse {
  if (aktuell) return aktuell
  try {
    const wert = window.localStorage.getItem(SCHLUESSEL)
    aktuell = istGroesse(wert) ? wert : 'auto'
  } catch {
    aktuell = 'auto'
  }
  return aktuell
}

/** Schreibt die Größe ans <html>-Element; main.tsx ruft das vor dem ersten Rendern, damit nichts springt. */
export function wendeGroesseAn(groesse: Groesse = anzeigeGroesse()) {
  if (groesse === 'auto') delete document.documentElement.dataset.groesse
  else document.documentElement.dataset.groesse = groesse
}

export function setzeGroesse(groesse: Groesse) {
  aktuell = groesse
  try {
    if (groesse === 'auto') window.localStorage.removeItem(SCHLUESSEL)
    else window.localStorage.setItem(SCHLUESSEL, groesse)
  } catch { /* nur Komfort */ }
  wendeGroesseAn(groesse)
  zuhoerer.forEach((f) => f())
}

export function beobachteGroesse(f: () => void) {
  zuhoerer.add(f)
  return () => { zuhoerer.delete(f) }
}
