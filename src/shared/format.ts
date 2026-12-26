// Zahlen und Daten in der Sprache der Oberfläche. Deutsch heißt hier österreichisches Deutsch.

export const LOCALE: Record<string, string> = { de: 'de-AT', en: 'en-GB' }
export const locale = (sprache: string) => LOCALE[sprache.slice(0, 2)] ?? LOCALE.de

export const euro = (n: number, loc: string) => n.toLocaleString(loc, { style: 'currency', currency: 'EUR' })

/** Ein Betrag zum Bearbeiten in einem Eingabefeld: „0,60“ auf Deutsch, „0.60“ auf Englisch, ohne Tausenderpunkt. */
export const betragFeld = (n: number, loc: string) => n.toLocaleString(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false })

/** Eine Dezimalzahl mit einer Stelle: „4,2“ bzw. „4.2“. */
export const zahl1 = (n: number, loc: string) => n.toLocaleString(loc, { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** „Samstag, 29. November“ */
export const datumLang = (d: Date, loc: string) => d.toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long' })

/** „Sa., 29.11.“ */
export const datumKurz = (d: Date, loc: string) => d.toLocaleDateString(loc, { weekday: 'short', day: 'numeric', month: 'numeric' })

/** „29.11.“ */
export const tagMonat = (d: Date, loc: string) => d.toLocaleDateString(loc, { day: 'numeric', month: 'numeric' })

export const wochentag = (d: Date, loc: string) => d.toLocaleDateString(loc, { weekday: 'long' })
export const wochentagKurz = (d: Date, loc: string) => d.toLocaleDateString(loc, { weekday: 'short' })

/** „18:00“ */
export const uhr = (d: Date, loc: string) => d.toLocaleTimeString(loc, { hour: 'numeric', minute: '2-digit' })

/** Restzeit in Tagen, Stunden, Minuten – die Übersetzung setzt sie zusammen. */
export function restzeit(jetzt: Date, ziel: Date) {
  const ms = Math.max(0, ziel.getTime() - jetzt.getTime())
  return {
    tage: Math.floor(ms / 86_400_000),
    stunden: Math.floor((ms % 86_400_000) / 3_600_000),
    minuten: Math.floor((ms % 3_600_000) / 60_000),
  }
}
