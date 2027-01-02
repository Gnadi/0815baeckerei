// Der Schlüssel aus dem Link einer E-Mail (`?k=…`) soll nicht in der Adresszeile stehen bleiben: Dort landet
// er im Verlauf, in geteilten Links und in den Zugriffsprotokollen des Hostings. Die Seite nimmt ihn beim
// ersten Laden heraus und merkt ihn sich für diesen Tab, damit Neuladen weiter funktioniert.

type LinkArt = 'bestellung' | 'abo' | 'firma'
const name = (art: LinkArt, id: string) => `semmelpost:schluessel:${art}:${id}`

export function linkSchluessel(art: LinkArt, id: string): string {
  const q = new URLSearchParams(window.location.search)
  const k = q.get('k')
  try {
    if (k) {
      window.sessionStorage.setItem(name(art, id), k)
      q.delete('k')
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${q.size ? `?${q}` : ''}${window.location.hash}`)
      return k
    }
    return window.sessionStorage.getItem(name(art, id)) ?? ''
  } catch {
    // Ohne sessionStorage (privater Modus mancher Browser) bleibt der Schlüssel eben in der Adresse.
    return k ?? ''
  }
}

/** Vergisst den Schlüssel in diesem Tab wieder, etwa bei „Auf diesem Gerät vergessen“. */
export function vergissSchluessel(art: LinkArt, id: string) {
  try { window.sessionStorage.removeItem(name(art, id)) } catch { /* Ohne sessionStorage ist auch nichts gemerkt. */ }
}
