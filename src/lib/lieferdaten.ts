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
  /** Wann gemerkt (ms). Nach GEMERKT_TAGE ohne neue Bestellung vergisst der Browser alles. */
  am?: number
}

/** Ein Jahr: Wer so lange nicht bestellt hat, soll seine Adresse nicht mehr auf dem Gerät haben. */
export const GEMERKT_TAGE = 365

export function liesGemerkt(slug: string, jetzt = Date.now()): Gemerkt | null {
  try {
    const roh = window.localStorage.getItem(schluessel(slug))
    if (!roh) return null
    const g = JSON.parse(roh) as Gemerkt
    if (!g || typeof g.korb !== 'object') return null
    if (typeof g.am === 'number' && jetzt - g.am > GEMERKT_TAGE * 86_400_000) {
      vergiss(slug)
      return null
    }
    return g
  } catch {
    return null
  }
}

/** „Gemerkte Adresse löschen“ auf dem Zettel – etwa auf einem geteilten Gerät. */
export function vergiss(slug: string) {
  try { window.localStorage.removeItem(schluessel(slug)) } catch { /* nichts zu tun */ }
}

export function merke(slug: string, korb: Warenkorb, daten: Lieferdaten | null) {
  try {
    const eintrag: Gemerkt = { korb, am: Date.now() }
    if (daten) {
      const { abo: _abo, ...rest } = daten
      eintrag.daten = rest
    }
    window.localStorage.setItem(schluessel(slug), JSON.stringify(eintrag))
  } catch { /* nur Komfort */ }
}
