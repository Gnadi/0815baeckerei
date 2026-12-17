import { anlassWerte } from './anlaesse'
import { datumKurz, wochentag } from './format'
import { bestellschluss, naechsteLiefertage } from './liefertage'
import type { BaeckereiSeite, GebaeckForm } from './typen'
import { naechstesMal } from './werbekalender'
import { wandzeit } from './zeit'

// Fertige Social-Media-Beiträge: pro Anlass ein Bild, das man so posten kann. Hier steht nur, was
// auf das Bild gehört – wenige Wörter, eine Zeile Fakten, die Adresse. Der Text kommt aus den
// Übersetzungen (verwaltung.json, social.beitrag.<art>), gezeichnet wird in `lib/bild.ts`.

export const BEITRAEGE = ['allgemein', 'erinnerung', 'abo', 'neu', 'liefertag', 'gebiet', 'urlaub', 'bewertung'] as const
export type BeitragsArt = (typeof BEITRAEGE)[number]

/**
 * Das Foto zu einem Beitrag. Ohne eigenes Foto der Bäckerei kommt ein Beispielfoto zum Motiv
 * (`public/beispielfotos/<motiv>.webp`): echtes Gebäck wirkt, Zeichnungen lasen alle Prüfer als Clipart.
 */
export const MOTIVE = [
  'semmeln', 'brot', 'croissant', 'brezel', 'zopf', 'schnecke', 'kekse', 'fruehstueck', 'lieferung',
  'valentinstag', 'krapfen', 'osterpinze', 'muttertag', 'allerheiligen', 'martini', 'advent', 'nikolaus', 'weihnachten', 'silvester',
] as const
export type Motiv = (typeof MOTIVE)[number]

const MOTIV_ZU: Record<BeitragsArt, Motiv> = {
  allgemein: 'fruehstueck', erinnerung: 'brot', abo: 'croissant', neu: 'semmeln',
  liefertag: 'lieferung', gebiet: 'lieferung', urlaub: 'schnecke', bewertung: 'zopf',
}

/** Beim neuen Gebäck ein Motiv, das zu dessen Form passt. */
export const FORM_MOTIV: Record<GebaeckForm, Motiv> = {
  semmel: 'semmeln', dinkel: 'semmeln', flesserl: 'semmeln', brezel: 'brezel', laib: 'brot', zopf: 'zopf', linzer: 'kekse', schnecke: 'schnecke',
}

/** Was die Bäckerei zu einem Beitrag noch wählen kann. */
export interface BeitragsEingabe {
  produkt?: string
  ort?: string
  /** Anlass „liefertag“: der neue Liefertag (0 = Sonntag). */
  tag?: number
}

export const EINGABE_ZU: Partial<Record<BeitragsArt, keyof BeitragsEingabe>> = { neu: 'produkt', gebiet: 'ort', liefertag: 'tag' }

export interface Beitrag {
  art: BeitragsArt | 'saison'
  /** Eindeutig auf der Seite und im Dateinamen: die Art, bei Saison-Beiträgen das Fest. */
  id: string
  /** Kleine Zeile über der Überschrift. */
  kicker: string
  titel: string
  /** Höchstens zwei kurze Zeilen. */
  fakten: string[]
  /** Wovon das Beispielfoto handelt, solange die Bäckerei kein eigenes einsetzt. */
  motiv: Motiv
  /** Ohne diese Angabe stimmt das Bild nicht (kein Betriebsurlaub, kein Gebäck eingetragen). */
  fehlt: 'urlaub' | 'produkt' | null
}

export type Uebersetze = (schluessel: string, werte?: Record<string, string | number>) => string

export interface BeitragsKontext {
  seite: Pick<BaeckereiSeite, 'einstellungen' | 'produkte' | 'kanaele'>
  eingabe: BeitragsEingabe
  loc: string
  /** „Sa, So · 6:00–9:00“ */
  wann: string
  /** „bis 18 Uhr am Vortag“ */
  schluss: string
  jetzt?: Date
}

/** Die Liefertage in Wochenreihenfolge (Mo zuerst). */
export const liefertageDerWoche = (liefertage: number[]) => [...liefertage].sort((x, y) => ((x + 6) % 7) - ((y + 6) % 7))

export function beitrag(art: BeitragsArt, k: BeitragsKontext, f: Uebersetze): Beitrag {
  const { seite, eingabe, loc } = k
  const e = seite.einstellungen
  const jetzt = k.jetzt ?? new Date()
  const text = (teil: string, werte?: Record<string, string | number>) => f(`social.beitrag.${art}.${teil}`, werte)
  const grund = { art, id: art, fehlt: null, motiv: MOTIV_ZU[art] } as const
  const tagName = (w: number) => wochentag(new Date(2026, 10, 1 + w), loc)

  switch (art) {
    case 'erinnerung': {
      // Der nächste Liefertag mit seinem Bestellschluss – konkret wirkt mehr als eine Regel.
      const tag = naechsteLiefertage(wandzeit(jetzt), e, 1)[0]
      const schluss = tag ? bestellschluss(tag, e) : null
      const uhrzeit = schluss ? schluss.toLocaleTimeString(loc, { hour: 'numeric', minute: '2-digit' }) : ''
      return {
        ...grund,
        kicker: tag ? text('kicker', { tag: wochentag(tag, loc) }) : '',
        titel: text('titel'),
        fakten: schluss ? [text('fakt', { tag: wochentag(schluss, loc), uhr: uhrzeit })] : [k.schluss],
      }
    }
    case 'abo': {
      const { werte } = anlassWerte('abo', seite, {}, loc, jetzt)
      return { ...grund, kicker: text('kicker'), titel: text('titel', werte), fakten: [text('fakt')] }
    }
    case 'neu': {
      const { werte, fehlt } = anlassWerte('neu', seite, { produkt: eingabe.produkt }, loc, jetzt)
      const produkt = seite.produkte.find((p) => p.name === werte.produkt)
      return {
        // Die Beschreibung aus dem Sortiment sagt mehr über ein neues Produkt als die Lieferzeiten.
        ...grund, kicker: text('kicker'), titel: werte.produkt, fakten: [produkt?.notiz || k.wann],
        motiv: produkt ? FORM_MOTIV[produkt.form] : grund.motiv, fehlt: fehlt === 'produkt' ? 'produkt' : null,
      }
    }
    case 'liefertag': {
      const tage = liefertageDerWoche(e.liefertage)
      const tag = eingabe.tag !== undefined && (e.liefertage as number[]).includes(eingabe.tag) ? eingabe.tag : (tage[tage.length - 1] ?? 0)
      return { ...grund, kicker: text('kicker'), titel: text('titel', { tag: tagName(tag) }), fakten: [k.wann] }
    }
    case 'gebiet': {
      const { werte } = anlassWerte('gebiet', seite, { ort: eingabe.ort }, loc, jetzt)
      return { ...grund, kicker: text('kicker'), titel: text('titel', werte), fakten: [k.wann] }
    }
    case 'urlaub': {
      const { werte, fehlt } = anlassWerte('urlaub', seite, {}, loc, jetzt)
      return {
        ...grund, kicker: text('kicker'), titel: text('titel'),
        fakten: fehlt ? [] : [text('fakt1', werte), text('fakt2')], fehlt: fehlt ? 'urlaub' : null,
      }
    }
    case 'bewertung':
      return { ...grund, kicker: text('kicker'), titel: text('titel'), fakten: [text('fakt')] }
    default:
      return { ...grund, kicker: text('kicker'), titel: text('titel'), fakten: [k.wann, text('fakt', { schluss: k.schluss })] }
  }
}

/** Das Motiv zu jedem Fest; die Fastenzeit hat ihre Brezen. */
export const SAISON_MOTIV: Record<string, Motiv> = {
  valentinstag: 'valentinstag', fasching: 'krapfen', fastenzeit: 'brezel', ostern: 'osterpinze', muttertag: 'muttertag',
  allerheiligen: 'allerheiligen', martini: 'martini', advent: 'advent', nikolaus: 'nikolaus', weihnachten: 'weihnachten', silvester: 'silvester',
}

/** Ein Beitrag zu einem Fest aus dem Werbekalender (Ostern, Advent, …), mit dem nächsten Datum. */
export function saisonBeitrag(schluessel: string, k: BeitragsKontext, f: Uebersetze): Beitrag {
  const tag = naechstesMal(schluessel, wandzeit(k.jetzt ?? new Date()))
  const datum = tag ? datumKurz(tag, k.loc) : ''
  const text = (teil: string) => f(`social.saison.${schluessel}.${teil}`, { datum, schluss: k.schluss })
  return {
    art: 'saison', id: schluessel, motiv: SAISON_MOTIV[schluessel] ?? 'fruehstueck', fehlt: null,
    kicker: text('kicker'), titel: text('titel'), fakten: [text('fakt')],
  }
}
