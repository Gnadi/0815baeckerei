import { leseAdressblatt, type Adressblatt } from '../lib/adressregister'

// Adressregister-Dateien aus public/adressen/ (eigener Server, kein Kartendienst). Einmal geladen bleiben sie bis zum
// Neuladen der Seite; den Rest übernimmt der Service Worker (vite.config.ts), auch im Funkloch.

const geladen = new Map<string, Promise<Adressblatt | null>>()

async function hole(plz: string): Promise<Adressblatt | null> {
  const r = await fetch(`/adressen/${plz}.json`)
  // Eine Postleitzahl, die es nicht gibt, ist kein Fehler. Manche Server antworten darauf mit der Startseite.
  if (r.status === 404 || (r.ok && !r.headers.get('content-type')?.includes('json'))) return null
  if (!r.ok) throw new Error(`adressen-${r.status}`)
  return leseAdressblatt(await r.json())
}

/** Das Adressblatt einer Postleitzahl; null, wenn es keines gibt. Wirft nur bei Netz- und Serverfehlern. */
export function ladeAdressblatt(plz: string): Promise<Adressblatt | null> {
  if (!/^\d{4}$/.test(plz)) return Promise.resolve(null)
  const alt = geladen.get(plz)
  if (alt) return alt
  const neu = hole(plz)
  geladen.set(plz, neu)
  neu.catch(() => geladen.delete(plz))
  return neu
}
