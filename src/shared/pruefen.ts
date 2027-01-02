import { MAX_SCHLIESSZEITEN, minuten, normalZeit, ZEIT_MUSTER } from './bereinigen'
import { ALLERGENE, FORMEN, type Einstellungen } from './typen'
import { ausSchluessel } from './zeit'

// Die strenge Prüfung für die Formulare der Verwaltung: Sie sagt, welches Feld nicht passt.
// firestore.rules prüft dieselben Bereiche (Typen, Grenzen); was die Regeln nicht können
// (Reihenfolge von Zeiten, jedes Element einer Liste), fangen hier das Formular und beim
// Veröffentlichen bereinigen.ts ab. Ändert sich eine Grenze, dann hier und in den Regeln.

export const GRENZEN_PRODUKT = { name: [1, 60], notiz: [0, 120], preis: [0, 500], kontingent: [0, 10000] } as const
/** Mehr Produkte passen nicht sinnvoll auf einen Zettel (und in ein Firestore-Dokument). */
export const MAX_PRODUKTE = 60

export interface ProduktDaten {
  name: string
  notiz: string
  preis: number
  form: (typeof FORMEN)[number]
  kontingent: number
  allergene: (typeof ALLERGENE)[number][]
  reihenfolge: number
  aktiv: boolean
  /** Steht nicht auf dem Zettel; bestellen kann es nur eine Firma, in deren Preisliste es einen Preis hat. */
  nurFirmen: boolean
}

export type ProduktFehler = 'name' | 'notiz' | 'preis' | 'form' | 'kontingent' | 'allergene'

export function pruefeProdukt(p: ProduktDaten): ProduktFehler | null {
  const n = p.name.trim()
  if (n.length < GRENZEN_PRODUKT.name[0] || n.length > GRENZEN_PRODUKT.name[1]) return 'name'
  if (p.notiz.length > GRENZEN_PRODUKT.notiz[1]) return 'notiz'
  if (!Number.isFinite(p.preis) || p.preis < GRENZEN_PRODUKT.preis[0] || p.preis > GRENZEN_PRODUKT.preis[1]) return 'preis'
  if (!FORMEN.includes(p.form)) return 'form'
  if (!Number.isInteger(p.kontingent) || p.kontingent < GRENZEN_PRODUKT.kontingent[0] || p.kontingent > GRENZEN_PRODUKT.kontingent[1]) return 'kontingent'
  if (!p.allergene.every((a) => ALLERGENE.includes(a)) || new Set(p.allergene).size !== p.allergene.length) return 'allergene'
  return null
}

/** „0,60“ und „0.6“ → 0.6; Unlesbares → NaN. Auf Cent gerundet. */
export function preisAus(text: string): number {
  const t = text.trim().replace(/\s|€/g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return NaN
  return Math.round(Number(t) * 100) / 100
}

/** Lieferfenster von `von` bis zum Beginn `bis`, im Abstand ihrer Länge. */
export function fensterAus(von: string, bis: string, laenge: number): string[] {
  if (!ZEIT_MUSTER.test(von) || !ZEIT_MUSTER.test(bis) || laenge < 10) return []
  const fenster: string[] = []
  for (let m = minuten(von); m <= minuten(bis) && fenster.length < 24; m += laenge) {
    fenster.push(`${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`)
  }
  return fenster
}

export type EinstellungsFehler =
  | 'liefertage' | 'bestellschluss' | 'backbeginn' | 'zeitfenster' | 'fensterMinuten' | 'liefergebuehr'
  | 'gratisAb' | 'kapazitaet' | 'liefergebiet' | 'vorausTage' | 'reihenfolge' | 'geschlossen'

const ganz = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max
const zahl = (v: number, min: number, max: number) => Number.isFinite(v) && v >= min && v <= max

/** Dieselben Grenzen prüft firestore.rules (gueltigeEinstellungen); tests/emulator/regeln.test.ts hält beide gleich. */
export const GRENZEN_EINSTELLUNGEN = {
  tageVorher: [0, 7], zeitfenster: [1, 24], fensterMinuten: [10, 240], liefergebuehr: [0, 50], gratisAb: [0, 500],
  kapazitaet: [0, 500], plz: [0, 50], strassen: [0, 300], vorausTage: [1, 14],
} as const
const G = GRENZEN_EINSTELLUNGEN

export function pruefeEinstellungen(e: Einstellungen): EinstellungsFehler | null {
  if (e.liefertage.length === 0 || !e.liefertage.every((t) => ganz(t, 0, 6)) || new Set(e.liefertage).size !== e.liefertage.length) return 'liefertage'
  if (!ganz(e.bestellschluss.tageVorher, ...G.tageVorher) || !ZEIT_MUSTER.test(e.bestellschluss.uhrzeit)) return 'bestellschluss'
  if (!ZEIT_MUSTER.test(e.backbeginn)) return 'backbeginn'
  if (e.zeitfenster.length < G.zeitfenster[0] || e.zeitfenster.length > G.zeitfenster[1] || !e.zeitfenster.every((z) => ZEIT_MUSTER.test(z))) return 'zeitfenster'
  if (!ganz(e.fensterMinuten, ...G.fensterMinuten)) return 'fensterMinuten'
  if (!zahl(e.liefergebuehr, ...G.liefergebuehr)) return 'liefergebuehr'
  if (e.gratisAb !== null && !zahl(e.gratisAb, ...G.gratisAb)) return 'gratisAb'
  if (!ganz(e.kapazitaet, ...G.kapazitaet)) return 'kapazitaet'
  if (e.plaetzeZeigen !== undefined && typeof e.plaetzeZeigen !== 'boolean') return 'kapazitaet'
  if (e.liefergebiet.plz.length > G.plz[1] || e.liefergebiet.strassen.length > G.strassen[1]) return 'liefergebiet'
  if (e.liefergebiet.plz.some((p) => !/^[0-9A-Za-z -]{3,10}$/.test(p)) || e.liefergebiet.strassen.some((s) => s.length < 2 || s.length > 80)) return 'liefergebiet'
  if (!ganz(e.vorausTage, ...G.vorausTage)) return 'vorausTage'
  if (e.geschlossen.length > MAX_SCHLIESSZEITEN || !e.geschlossen.every((z) => ausSchluessel(z.von) && ausSchluessel(z.bis) && z.von <= z.bis)) return 'geschlossen'
  // Bestellschluss → Backstube → erstes Lieferfenster: sonst backt man vor dem Bestellschluss.
  const erstes = minuten(normalZeit(e.zeitfenster[0]))
  if (minuten(e.backbeginn) > erstes) return 'reihenfolge'
  if (e.bestellschluss.tageVorher === 0 && minuten(e.bestellschluss.uhrzeit) > minuten(e.backbeginn)) return 'reihenfolge'
  return null
}
