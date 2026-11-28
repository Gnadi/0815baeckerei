import type { Lieferdaten } from '../shared/bestellung'
import type { Einstellungen, Warenkorb } from '../shared/typen'

export { imGebiet, type Lieferdaten } from '../shared/bestellung'

export function leereLieferdaten(e: Einstellungen): Lieferdaten {
  return {
    name: '', email: '', telefon: '', strasse: '', hausnummer: '', stock: '',
    plz: e.liefergebiet.plz.length === 1 ? e.liefergebiet.plz[0] : '',
    hinweis: '',
    zeit: e.zeitfenster[Math.floor(e.zeitfenster.length / 2)] ?? '',
    zahlung: 'bar',
    abo: false,
    erinnern: true,
  }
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
