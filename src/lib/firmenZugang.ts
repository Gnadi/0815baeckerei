// Der Zugang einer Firma zu ihrem Bestellblatt, gemerkt auf diesem Gerät. Anders als bei einer einzelnen
// Bestellung (linkSchluessel.ts) reicht der Tab nicht: Ein Hotel bestellt jede Woche und legt sich die Seite als
// Lesezeichen an – dort steht der Schlüssel nicht, weil er sofort aus der Adresszeile verschwindet.
// Gemerkt wird erst, wenn der Server den Schlüssel angenommen hat; „Auf diesem Gerät vergessen“ löscht ihn.
// Je Bäckerei eine Firma: Unter /b/<slug> teilen sich mehrere Bäckereien denselben Speicher.

export interface FirmenZugang { id: string; schluessel: string }

const name = (slug: string) => `semmelpost:firma:${slug}`

export function gemerkterZugang(slug: string): FirmenZugang | null {
  try {
    const d = JSON.parse(window.localStorage.getItem(name(slug)) ?? 'null') as Partial<FirmenZugang> | null
    return d && typeof d.id === 'string' && typeof d.schluessel === 'string' ? { id: d.id, schluessel: d.schluessel } : null
  } catch {
    return null
  }
}

export function merkeZugang(slug: string, zugang: FirmenZugang) {
  try { window.localStorage.setItem(name(slug), JSON.stringify(zugang)) } catch { /* Ohne Speicher braucht es jedes Mal den Link aus der E-Mail. */ }
}

export function vergissZugang(slug: string) {
  try { window.localStorage.removeItem(name(slug)) } catch { /* Dann ist auch nichts gemerkt. */ }
}
