// Uhrzeit „an der Wand“ der Bäckerei. Die Liefertag-Logik (liefertage.ts) rechnet mit den
// lokalen Feldern eines Date. Im Browser der Kundschaft stimmt das von selbst; die Cloud
// Functions laufen in UTC und rechnen `jetzt` deshalb zuerst hiermit um.

/** Alle Bäckereien liegen vorerst in Österreich. Pro Bäckerei einstellbar, wenn es nötig wird. */
export const ZEITZONE = 'Europe/Vienna'

/**
 * Ein Date, dessen lokale Felder (getHours, getDate, …) die Wanduhr in `zeitzone` zeigen –
 * egal, in welcher Zeitzone der Code läuft. Für Vergleiche mit liefertage.ts gedacht, nicht
 * als echter Zeitpunkt.
 */
export function wandzeit(jetzt: Date, zeitzone = ZEITZONE): Date {
  const teile = new Intl.DateTimeFormat('en-GB', {
    timeZone: zeitzone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(jetzt)
  const wert = (typ: string) => Number(teile.find((t) => t.type === typ)?.value)
  return new Date(wert('year'), wert('month') - 1, wert('day'), wert('hour'), wert('minute'), wert('second'))
}

const zwei = (n: number) => String(n).padStart(2, '0')

/** Ein Liefertag als Schlüssel: "2026-11-29" (lokale Felder). */
export const tagSchluessel = (d: Date) => `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`

/** Ein Zeitpunkt an der Wanduhr als Text: "2026-11-28T18:00" (lokale Felder). Sortiert wie die Zeit. */
export const wandText = (d: Date) => `${tagSchluessel(d)}T${zwei(d.getHours())}:${zwei(d.getMinutes())}`

/** "2026-11-28T18:00" → lokaler Zeitpunkt, oder null bei allem anderen. */
export function ausWandText(s: unknown): Date | null {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{1,2}:\d{2}$/.test(s)) return null
  const tag = ausSchluessel(s.slice(0, 10))
  if (!tag) return null
  const [h, m] = s.slice(11).split(':').map(Number)
  tag.setHours(h, m)
  return tag
}

/** "2026-11-29" → lokaler Tagesbeginn, oder null bei allem anderen. */
export function ausSchluessel(s: unknown): Date | null {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const [j, m, t] = s.split('-').map(Number)
  const d = new Date(j, m - 1, t)
  return tagSchluessel(d) === s ? d : null
}
