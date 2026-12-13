import { GRENZEN_KONTAKT, LEERER_KONTAKT, type Kontakt } from './neueBaeckerei'
import { ALLERGENE, FORMEN, type Allergen, type Einstellungen, type GebaeckForm, type Produkt, type Wochentag, type Zeitraum } from './typen'
import { ausSchluessel } from './zeit'

// Aus Firestore kommt Ungetipptes. Diese Funktionen machen daraus immer etwas Gültiges:
// Fehlendes oder Falsches bekommt einen harmlosen Standardwert, statt den Zettel abstürzen zu
// lassen. Die Spiegel-Function nutzt sie vor dem Veröffentlichen, der Zettel nach dem Laden.

export const ZEIT_MUSTER = /^([01]?\d|2[0-3]):[0-5]\d$/

const text = (v: unknown, standard = '') => (typeof v === 'string' ? v : standard)
const zahl = (v: unknown, standard: number) => (typeof v === 'number' && Number.isFinite(v) ? v : standard)
const texte = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
const objekt = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {})
const zeit = (v: unknown, standard: string) => (typeof v === 'string' && ZEIT_MUSTER.test(v) ? normalZeit(v) : standard)
const begrenzt = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/** Mehr Schließzeiten braucht niemand; die Grenze steht auch in firestore.rules. */
export const MAX_SCHLIESSZEITEN = 50

/**
 * Schließzeiten: nur gültige Tage, `von` nicht nach `bis`, nach Beginn sortiert. Vergangene
 * bleiben stehen – wegräumen ist Sache der Verwaltung, die weiß, welcher Tag heute ist.
 */
export function bereinigeSchliesszeiten(roh: unknown): Zeitraum[] {
  return (Array.isArray(roh) ? roh : [])
    .map((z) => objekt(z))
    .filter((z) => ausSchluessel(z.von) !== null && ausSchluessel(z.bis) !== null && String(z.von) <= String(z.bis))
    .map((z) => ({ von: String(z.von), bis: String(z.bis) }))
    .sort((a, b) => a.von.localeCompare(b.von))
    .slice(0, MAX_SCHLIESSZEITEN)
}

/** "06:30" → "6:30", wie der Zettel Zeiten zeigt. */
export function normalZeit(z: string): string {
  const [h, m] = z.split(':')
  return `${Number(h)}:${m}`
}

/** Minuten seit Mitternacht für "6:30" */
export const minuten = (z: string) => { const [h, m] = z.split(':').map(Number); return h * 60 + m }

export function bereinigeEinstellungen(roh: unknown): Einstellungen {
  const e = objekt(roh)
  const schluss = objekt(e.bestellschluss)
  const gebiet = objekt(e.liefergebiet)
  const fenster = [...new Set(texte(e.zeitfenster).filter((z) => ZEIT_MUSTER.test(z)).map(normalZeit))].sort((a, b) => minuten(a) - minuten(b))
  return {
    liefertage: [...new Set((Array.isArray(e.liefertage) ? e.liefertage : []).filter((t): t is Wochentag => Number.isInteger(t) && t >= 0 && t <= 6))],
    bestellschluss: { tageVorher: begrenzt(Math.round(zahl(schluss.tageVorher, 1)), 0, 7), uhrzeit: zeit(schluss.uhrzeit, '18:00') },
    backbeginn: zeit(e.backbeginn, '3:00'),
    zeitfenster: fenster.slice(0, 24),
    fensterMinuten: begrenzt(zahl(e.fensterMinuten, 30), 10, 240),
    liefergebuehr: begrenzt(zahl(e.liefergebuehr, 0), 0, 50),
    gratisAb: typeof e.gratisAb === 'number' && Number.isFinite(e.gratisAb) ? begrenzt(e.gratisAb, 0, 500) : null,
    kapazitaet: begrenzt(Math.round(zahl(e.kapazitaet, 40)), 0, 500),
    plaetzeZeigen: e.plaetzeZeigen !== false,
    kartenzahlung: e.kartenzahlung === true,
    liefergebiet: { plz: texte(gebiet.plz).slice(0, 50), strassen: texte(gebiet.strassen).slice(0, 300) },
    vorausTage: begrenzt(Math.round(zahl(e.vorausTage, 5)), 1, 14),
    geschlossen: bereinigeSchliesszeiten(e.geschlossen),
  }
}

/** Ein Produkt für den Zettel, oder null, wenn Name oder Preis fehlen. */
export function bereinigeProdukt(id: string, roh: unknown): Produkt | null {
  const p = objekt(roh)
  const name = text(p.name).trim()
  const preis = zahl(p.preis, NaN)
  if (!name || !Number.isFinite(preis) || preis < 0) return null
  return {
    id,
    name,
    notiz: text(p.notiz),
    preis,
    form: FORMEN.includes(p.form as GebaeckForm) ? (p.form as GebaeckForm) : 'semmel',
    kontingent: Math.max(0, Math.round(zahl(p.kontingent, 0))),
    allergene: texte(p.allergene).filter((a): a is Allergen => (ALLERGENE as readonly string[]).includes(a)),
  }
}

/** Kontakt und Impressum: nur Text, auf die Grenzen gekürzt; ohne Angaben null. */
export function bereinigeKontakt(roh: unknown): Kontakt | null {
  const k = objekt(roh)
  const ergebnis = { ...LEERER_KONTAKT }
  for (const [feld, max] of Object.entries(GRENZEN_KONTAKT) as [keyof Kontakt, number][]) ergebnis[feld] = text(k[feld]).trim().slice(0, max)
  return Object.values(ergebnis).some(Boolean) ? ergebnis : null
}
