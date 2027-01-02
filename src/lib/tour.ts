import type { VerwalteteBestellung } from '../services/pruefeBestellung'
import { betragFeld } from '../shared/format'

// Tour und Export für die Verwaltung. Reine Funktionen, damit sie testbar sind.

/** „Hauptstraße 3, 4020 Linz“ – so findet ein Kartendienst die Adresse. */
export const kartenAdresse = (b: VerwalteteBestellung, ort: string) =>
  `${b.adresse.strasse} ${b.adresse.hausnummer}, ${b.adresse.plz}${ort ? ` ${ort}` : ''}`

export const kartenLink = (adresse: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(adresse)}`

/** Startet die Navigation zu einer Adresse vom eigenen Standort; am Handy öffnet sich die Google-Maps-App. */
export const navigationsLink = (adresse: string) =>
  `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', destination: adresse, travelmode: 'driving', dir_action: 'navigate' })}`

/** Für `tel:`-Links: nur Ziffern und ein führendes Plus. */
export const telefonLink = (telefon: string) => `tel:${telefon.replace(/(?!^\+)\D/g, '')}`

/** Google Maps nimmt höchstens neun Zwischenziele; längere Touren werden in Etappen geteilt. */
export const HALTE_PRO_ROUTE = 10

/** Routen-Links für die Adressen in dieser Reihenfolge; Start ist der eigene Standort. */
export function routenLinks(adressen: string[]): string[] {
  const links: string[] = []
  for (let i = 0; i < adressen.length; i += HALTE_PRO_ROUTE) {
    const teil = adressen.slice(i, i + HALTE_PRO_ROUTE)
    const ziel = teil[teil.length - 1]
    const zwischen = teil.slice(0, -1)
    const q = new URLSearchParams({ api: '1', destination: ziel, travelmode: 'driving' })
    if (zwischen.length) q.set('waypoints', zwischen.join('|'))
    links.push(`https://www.google.com/maps/dir/?${q.toString()}`)
  }
  return links
}

/**
 * Ein CSV-Feld; Excel im deutschsprachigen Raum erwartet Strichpunkte. Texte von Kund:innen,
 * die mit = + - @ (oder Tab/Zeilenumbruch) beginnen, würde Excel als Formel ausführen
 * („CSV-Injection“) – ein vorangestelltes Hochkomma macht sie zu Text und bleibt unsichtbar.
 */
const csvFeld = (v: string | number) => {
  const s = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v)
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Eine ganze Datei: `kopf` ist die übersetzte Kopfzeile (Strichpunkte). Mit BOM, damit Excel die Umlaute richtig liest. */
export const csvDatei = (kopf: string, zeilen: (string | number)[][]) =>
  '\ufeff' + [kopf, ...zeilen.map((z) => z.map(csvFeld).join(';'))].join('\r\n') + '\r\n'

/**
 * CSV der Bestellungen eines Tages. `kopf` ist die übersetzte Kopfzeile (Strichpunkte),
 * `text` übersetzt Status und Zahlart.
 */
export function alsCsv(liste: VerwalteteBestellung[], kopf: string, text: (schluessel: string) => string): string {
  return csvDatei(kopf, liste.map((b) => [
    b.nummer, text(`status.${b.status}`), b.zeit, b.kunde.name, b.kunde.email, b.kunde.telefon,
    b.adresse.strasse, b.adresse.hausnummer, b.adresse.stock, b.adresse.plz, b.hinweis,
    b.positionen.map((p) => `${p.menge}× ${p.name}`).join(', '),
    betragFeld(b.gesamt, 'de-AT'), text(`zahlung.${b.zahlung}`),
    b.ausserhalbGebiet ? 'x' : '', b.abo ? 'x' : '',
  ]))
}
