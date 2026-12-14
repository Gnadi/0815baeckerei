// Woher eine Bestellung kam: Der Link auf Flyern und in Beiträgen trägt `?q=<quelle>`. Die Liste ist
// fest, damit nie Beliebiges in einer Bestellung landet – ein Wert aus dem Browser ist nur ein Hinweis,
// kein Beweis, und enthält nie etwas über die Person.

export const QUELLEN = [
  // Gedrucktes: jedes Format einzeln, damit die Bäckerei sieht, was wirkt.
  'flyer', 'aushang', 'plakat', 'karte',
  // Kanäle
  'instagram', 'facebook', 'whatsapp', 'google', 'mail', 'gemeinde',
] as const

export type Quelle = (typeof QUELLEN)[number]

/** Ein Wert aus der Adresszeile oder einer Anfrage: nur Bekanntes, sonst null. */
export function pruefeQuelle(roh: unknown): Quelle | null {
  return typeof roh === 'string' && (QUELLEN as readonly string[]).includes(roh) ? (roh as Quelle) : null
}

/** Die Adresse für einen QR-Code oder Link mit Quelle. */
export const mitQuelle = (url: string, quelle: Quelle) => `${url}${url.includes('?') ? '&' : '?'}q=${quelle}`
