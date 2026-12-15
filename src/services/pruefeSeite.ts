import { bereinigeEinstellungen, bereinigeKontakt, bereinigeProdukt } from '../shared/bereinigen'
import { lesbar } from '../shared/farbe'
import { bereinigeKanaele } from '../shared/kanaele'
import type { BaeckereiSeite, Produkt } from '../shared/typen'

// Was aus Firestore kommt, ist nicht getippt. Fehlende oder falsche Felder bekommen einen
// harmlosen Standardwert, statt den Zettel abstürzen zu lassen; Produkte ohne Namen oder
// Preis fallen weg. Dieselben Regeln wendet die Spiegel-Function schon vor dem Schreiben an.

const text = (v: unknown, standard = '') => (typeof v === 'string' ? v : standard)
const objekt = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {})

export function pruefeSeite(id: string, slug: string, roh: unknown): BaeckereiSeite {
  const d = objekt(roh)
  return {
    id,
    slug,
    name: text(d.name, slug),
    ort: text(d.ort),
    sprache: d.sprache === 'en' ? 'en' : 'de',
    gruss: text(d.gruss),
    unterschrift: text(d.unterschrift, text(d.name, slug)),
    ueberUns: text(d.ueberUns),
    einstellungen: bereinigeEinstellungen(d.einstellungen),
    kontakt: bereinigeKontakt(d.kontakt),
    // Nur http(s)-Adressen, die der Spiegel gebaut hat; alles andere wird kein Bild.
    logoUrl: typeof d.logoUrl === 'string' && /^https?:\/\//.test(d.logoUrl) ? d.logoUrl : null,
    symbolUrl: typeof d.symbolUrl === 'string' && /^https?:\/\//.test(d.symbolUrl) ? d.symbolUrl : null,
    farbe: lesbar(d.farbe),
    kanaele: bereinigeKanaele(d.kanaele),
    produkte: (Array.isArray(d.produkte) ? d.produkte : [])
      .map((p) => bereinigeProdukt(text(objekt(p).id, text(objekt(p).name)), p))
      .filter((p): p is Produkt => p !== null),
  }
}
