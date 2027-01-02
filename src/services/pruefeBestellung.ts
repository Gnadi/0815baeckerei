import { minuten } from '../shared/bereinigen'
import type { BestellStatus } from '../shared/bestellung'
import type { Zahlweise } from '../shared/typen'

// Eine Bestellung, wie die Verwaltung sie zeigt. Geschrieben hat sie die Function, aber wie
// überall gilt: Was aus Firestore kommt, wird erst geprüft.

export interface VerwalteteBestellung {
  id: string
  /** "2026-11-28" */
  liefertag: string
  nummer: string
  status: BestellStatus
  zeit: string
  positionen: { id: string; name: string; preis: number; menge: number }[]
  zwischensumme: number
  lieferung: number
  gesamt: number
  zahlung: Zahlweise
  kunde: { name: string; email: string; telefon: string }
  adresse: { strasse: string; hausnummer: string; stock: string; plz: string }
  hinweis: string
  ausserhalbGebiet: boolean
  abo: boolean
  /** Von der Bäckerei eingetragen (Anruf, Geschäft) statt vom Zettel. */
  eingetragen: boolean
  /** Bei stornierten Bestellungen: wer storniert hat. */
  storniertVon: 'kunde' | 'baeckerei' | null
  /** Das Abo, zu dem die Bestellung gehört, oder null. */
  aboId: string | null
  /** Von einer Geschäftskundin (src/shared/firma.ts) – in der Auswertung getrennt von den Haushalten. */
  firma: { id: string; name: string; ort: string } | null
  /** Bis wann die Kundschaft noch ändern oder stornieren kann („2026-11-27T18:00“), oder ''. */
  bestellschluss: string
}

const text = (v: unknown) => (typeof v === 'string' ? v : '')
const zahl = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const objekt = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {})
const STATUS: BestellStatus[] = ['neu', 'gepackt', 'geliefert', 'storniert']

export function pruefeBestellung(id: string, roh: unknown): VerwalteteBestellung {
  const d = objekt(roh)
  const k = objekt(d.kunde)
  const a = objekt(d.adresse)
  return {
    id,
    liefertag: text(d.liefertag),
    nummer: text(d.nummer),
    status: STATUS.includes(d.status as BestellStatus) ? (d.status as BestellStatus) : 'neu',
    zeit: text(d.zeit),
    positionen: (Array.isArray(d.positionen) ? d.positionen : []).map((p) => {
      const o = objekt(p)
      return { id: text(o.id), name: text(o.name), preis: zahl(o.preis), menge: zahl(o.menge) }
    }),
    zwischensumme: zahl(d.zwischensumme),
    lieferung: zahl(d.lieferung),
    gesamt: zahl(d.gesamt),
    zahlung: d.zahlung === 'karte' || d.zahlung === 'rechnung' ? d.zahlung : 'bar',
    kunde: { name: text(k.name), email: text(k.email), telefon: text(k.telefon) },
    adresse: { strasse: text(a.strasse), hausnummer: text(a.hausnummer), stock: text(a.stock), plz: text(a.plz) },
    // Bei Firmen der feste Hinweis des Lieferorts („Hintereingang“) und der für diesen Tag.
    hinweis: [text(d.lieferhinweis), text(d.hinweis)].filter(Boolean).join(' · '),
    ausserhalbGebiet: d.ausserhalbGebiet === true,
    abo: d.abo === true,
    eingetragen: typeof d.eingetragenVon === 'string' && d.eingetragenVon !== '',
    storniertVon: d.storniertVon === 'kunde' || d.storniertVon === 'baeckerei' ? d.storniertVon : null,
    aboId: typeof d.aboId === 'string' && d.aboId ? d.aboId : null,
    firma: typeof d.firmaId === 'string' && d.firmaId ? { id: d.firmaId, name: text(d.firmaName), ort: text(d.firmaOrtName) } : null,
    bestellschluss: text(d.bestellschluss),
  }
}

/** Reihenfolge für die Tour: nach Lieferfenster, dann Straße und Hausnummer. */
export function nachTour(a: VerwalteteBestellung, b: VerwalteteBestellung): number {
  const z = (minuten(a.zeit || '0:00') || 0) - (minuten(b.zeit || '0:00') || 0)
  if (z !== 0) return z
  const s = a.adresse.strasse.localeCompare(b.adresse.strasse, 'de')
  if (s !== 0) return s
  return a.adresse.hausnummer.localeCompare(b.adresse.hausnummer, 'de', { numeric: true })
}

/** Summe pro Gebäck über alle nicht stornierten Bestellungen – was in ein Auto muss. */
export function backliste(bestellungen: VerwalteteBestellung[]): { id: string; name: string; menge: number }[] {
  const summe = new Map<string, { id: string; name: string; menge: number }>()
  for (const b of bestellungen) {
    if (b.status === 'storniert') continue
    for (const p of b.positionen) {
      const alt = summe.get(p.id)
      summe.set(p.id, { id: p.id, name: alt?.name ?? p.name, menge: (alt?.menge ?? 0) + p.menge })
    }
  }
  return [...summe.values()]
}
