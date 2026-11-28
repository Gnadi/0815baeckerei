import type { Einstellungen, Warenkorb, Zahlart } from '../shared/typen'

export interface Lieferdaten {
  name: string
  email: string
  telefon: string
  strasse: string
  hausnummer: string
  stock: string
  plz: string
  hinweis: string
  zeit: string
  zahlung: Zahlart
  abo: boolean
}

export function leereLieferdaten(e: Einstellungen): Lieferdaten {
  return {
    name: '', email: '', telefon: '', strasse: '', hausnummer: '', stock: '',
    plz: e.liefergebiet.plz.length === 1 ? e.liefergebiet.plz[0] : '',
    hinweis: '',
    zeit: e.zeitfenster[Math.floor(e.zeitfenster.length / 2)] ?? '',
    zahlung: 'bar',
    abo: false,
  }
}

const normal = (s: string) => s.trim().toLowerCase().replace(/str\.?(?=\s|$)/, 'straße')

/**
 * Liegt die Adresse im Liefergebiet? Nur ein Hinweis, keine Sperre: die Bäckerei
 * entscheidet am Ende selbst. Ohne Straßenliste zählt nur die Postleitzahl.
 */
export function imGebiet(d: Pick<Lieferdaten, 'strasse' | 'plz'>, gebiet: Einstellungen['liefergebiet']): boolean {
  if (gebiet.plz.length > 0 && d.plz && !gebiet.plz.includes(d.plz.trim())) return false
  if (gebiet.strassen.length === 0) return true
  const s = normal(d.strasse)
  return gebiet.strassen.some((r) => s.startsWith(normal(r)))
}

// Ohne Kundenkonto merkt sich der Browser die letzte Bestellung – pro Bäckerei und nur
// auf diesem Gerät, damit „wie letztes Mal“ und die Adresse beim nächsten Mal da sind.
const schluessel = (slug: string) => `semmelpost:letztes:${slug}`

export interface Gemerkt {
  korb: Warenkorb
  daten?: Omit<Lieferdaten, 'abo'>
}

export function liesGemerkt(slug: string): Gemerkt | null {
  try {
    const roh = window.localStorage.getItem(schluessel(slug))
    if (!roh) return null
    const g = JSON.parse(roh) as Gemerkt
    return g && typeof g.korb === 'object' ? g : null
  } catch {
    return null
  }
}

export function merke(slug: string, korb: Warenkorb, daten: Lieferdaten | null) {
  try {
    const eintrag: Gemerkt = { korb }
    if (daten) {
      const { abo: _abo, ...rest } = daten
      eintrag.daten = rest
    }
    window.localStorage.setItem(schluessel(slug), JSON.stringify(eintrag))
  } catch { /* nur Komfort */ }
}
