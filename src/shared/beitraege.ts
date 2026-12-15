// Texte für Beiträge in Netzwerken. Gepostet wird von Hand in der jeweiligen App: Semmelpost
// veröffentlicht nichts im Namen der Bäckerei. Hier steht nur, wie aus Überschrift und Satz ein
// Beitrag für den jeweiligen Kanal wird – pure Funktionen, gut testbar.

export const KANAELE = ['instagram', 'facebook', 'whatsapp', 'google'] as const
export type Kanal = (typeof KANAELE)[number]

/** „Linz-Urfahr“ → „#LinzUrfahr“; leer, wenn nichts Brauchbares übrig bleibt. */
export function ortTag(ort: string): string {
  const wort = ort.normalize('NFC').replace(/[^\p{L}\p{N}]/gu, '')
  return wort ? `#${wort}` : ''
}

/** Die Hashtags der Bäckerei (aus den Übersetzungen) plus der Ort, ohne Doppelte, höchstens `max`. */
export function hashtags(basis: string, ort: string, max = 6): string {
  const alle = [ortTag(ort), ...basis.split(/\s+/)].filter((t) => t.startsWith('#') && t.length > 1)
  // Der erste Eintrag gewinnt, auch bei anderer Schreibweise.
  const einzig = new Map<string, string>()
  for (const t of alle) if (!einzig.has(t.toLowerCase())) einzig.set(t.toLowerCase(), t)
  return [...einzig.values()].slice(0, max).join(' ')
}

export interface BeitragsTeile {
  titel: string
  text: string
  /** Link zum Zettel, mit Quelle des Kanals. */
  link: string
  /** „Bestellen: Link in der Bio.“ */
  bioZeile: string
  /** „Hier bestellen: <link>“ */
  bestellZeile: string
  hashtags: string
}

/**
 * Der fertige Text für einen Kanal.
 * - Instagram: Links sind in Beiträgen nicht anklickbar, deshalb der Hinweis auf die Bio.
 * - WhatsApp: *fett* für die Überschrift, der Link steht offen darunter.
 * - Google: Der Link gehört in den Knopf des Beitrags, nicht in den Text.
 */
export function beitrag(kanal: Kanal, t: BeitragsTeile): string {
  const absaetze = (...teile: string[]) => teile.map((s) => s.trim()).filter(Boolean).join('\n\n')
  switch (kanal) {
    case 'instagram': return absaetze(t.titel, t.text, t.bioZeile, t.hashtags)
    case 'facebook': return absaetze(t.titel, t.text, t.bestellZeile)
    case 'whatsapp': return `*${t.titel.replace(/\*/g, '').trim()}*\n${t.text.trim()}\n${t.link}`
    case 'google': return absaetze(t.titel, t.text)
  }
}
