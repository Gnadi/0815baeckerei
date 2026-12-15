// Wie groß Zettel und Verwaltung erscheinen. Das ist eine Vorliebe des Geräts (Bildschirm, Augen),
// nicht der Bäckerei und nicht der Person, deshalb liegt sie im localStorage und nicht in Firestore –
// so geht sie auch für Kund:innen ohne Konto. Die Größe steht als data-groesse am <html>-Element,
// die Stufen selbst stehen in styles.css.
// „normal“ ist das, was ohne Wahl gilt; die Verwaltung zoomt dann am Desktop nach Bildschirmbreite.
export const GROESSEN = ['klein', 'normal', 'gross'] as const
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
    aktuell = istGroesse(wert) ? wert : 'normal'
  } catch {
    aktuell = 'normal'
  }
  return aktuell
}

/** Schreibt die Größe ans <html>-Element; main.tsx ruft das vor dem ersten Rendern, damit nichts springt. */
export function wendeGroesseAn(groesse: Groesse = anzeigeGroesse()) {
  if (groesse === 'normal') delete document.documentElement.dataset.groesse
  else document.documentElement.dataset.groesse = groesse
}

export function setzeGroesse(groesse: Groesse) {
  aktuell = groesse
  try {
    if (groesse === 'normal') window.localStorage.removeItem(SCHLUESSEL)
    else window.localStorage.setItem(SCHLUESSEL, groesse)
  } catch { /* nur Komfort */ }
  wendeGroesseAn(groesse)
  zuhoerer.forEach((f) => f())
}

export function beobachteGroesse(f: () => void) {
  zuhoerer.add(f)
  return () => { zuhoerer.delete(f) }
}
