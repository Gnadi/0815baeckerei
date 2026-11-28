import { ALLERGENE, type Allergen, type BaeckereiSeite, type Einstellungen, type GebaeckForm, type Produkt, type Wochentag } from '../shared/typen'

// Was aus Firestore kommt, ist nicht getippt. Fehlende oder falsche Felder bekommen einen
// harmlosen Standardwert, statt den Zettel abstürzen zu lassen; Produkte ohne Namen oder
// Preis fallen weg.

const FORMEN: GebaeckForm[] = ['semmel', 'dinkel', 'brezel', 'flesserl', 'laib', 'zopf', 'linzer', 'schnecke']

const text = (v: unknown, standard = '') => (typeof v === 'string' ? v : standard)
const zahl = (v: unknown, standard: number) => (typeof v === 'number' && Number.isFinite(v) ? v : standard)
const texte = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
const objekt = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {})

function einstellungen(roh: unknown): Einstellungen {
  const e = objekt(roh)
  const schluss = objekt(e.bestellschluss)
  const gebiet = objekt(e.liefergebiet)
  return {
    liefertage: (Array.isArray(e.liefertage) ? e.liefertage : []).filter((t): t is Wochentag => Number.isInteger(t) && t >= 0 && t <= 6),
    bestellschluss: { tageVorher: zahl(schluss.tageVorher, 1), uhrzeit: text(schluss.uhrzeit, '18:00') },
    backbeginn: text(e.backbeginn, '3:00'),
    zeitfenster: texte(e.zeitfenster),
    fensterMinuten: zahl(e.fensterMinuten, 30),
    liefergebuehr: zahl(e.liefergebuehr, 0),
    gratisAb: typeof e.gratisAb === 'number' && Number.isFinite(e.gratisAb) ? e.gratisAb : null,
    kapazitaet: Math.max(1, Math.min(500, zahl(e.kapazitaet, 40))),
    kartenzahlung: e.kartenzahlung === true,
    liefergebiet: { plz: texte(gebiet.plz), strassen: texte(gebiet.strassen) },
    vorausTage: Math.max(1, Math.min(14, zahl(e.vorausTage, 5))),
  }
}

function produkt(roh: unknown): Produkt | null {
  const p = objekt(roh)
  const name = text(p.name)
  const preis = zahl(p.preis, NaN)
  if (!name || !Number.isFinite(preis)) return null
  const form = FORMEN.includes(p.form as GebaeckForm) ? (p.form as GebaeckForm) : 'semmel'
  return {
    id: text(p.id, name),
    name,
    notiz: text(p.notiz),
    preis,
    form,
    kontingent: Math.max(0, zahl(p.kontingent, 0)),
    allergene: texte(p.allergene).filter((a): a is Allergen => (ALLERGENE as readonly string[]).includes(a)),
  }
}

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
    einstellungen: einstellungen(d.einstellungen),
    produkte: (Array.isArray(d.produkte) ? d.produkte : []).map(produkt).filter((p): p is Produkt => p !== null),
  }
}
