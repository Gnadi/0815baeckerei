import { anlassWerte } from './anlaesse'
import { datumKurz, wochentag } from './format'
import { bestellschluss, naechsteLiefertage } from './liefertage'
import { FORMEN, type BaeckereiSeite, type GebaeckForm } from './typen'
import { naechstesMal } from './werbekalender'
import { wandzeit } from './zeit'

// Fertige Social-Media-Beiträge: pro Anlass ein Bild, das man so posten kann. Hier steht nur, was
// auf das Bild gehört – wenige Wörter, eine Zeile Fakten, die Adresse. Der Text kommt aus den
// Übersetzungen (verwaltung.json, social.beitrag.<art>), gezeichnet wird in `lib/bild.ts`.

export const BEITRAEGE = ['allgemein', 'erinnerung', 'abo', 'neu', 'liefertag', 'gebiet', 'urlaub', 'bewertung'] as const
export type BeitragsArt = (typeof BEITRAEGE)[number]

/**
 * Plakat: große Schrift auf der Farbe der Bäckerei, für Ankündigungen. Papier: Gebäck groß im Bild.
 * Danke: Dank und Bitte um eine Bewertung. Mit eigenem Foto wird jedes davon zum Foto-Layout.
 */
export type Layout = 'plakat' | 'papier' | 'danke'

/** Zeichnungen für Beiträge: die Formen des Sortiments und Festgebäck, das es dort nicht als Form gibt. */
export const FEST_FORMEN = ['krapfen', 'pinze'] as const
export type BildForm = GebaeckForm | (typeof FEST_FORMEN)[number]
export const LAYOUT: Record<BeitragsArt, Layout> = {
  allgemein: 'papier', erinnerung: 'plakat', abo: 'plakat', neu: 'papier',
  liefertag: 'plakat', gebiet: 'plakat', urlaub: 'papier', bewertung: 'danke',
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
  layout: Layout
  /** Runder Stempel („Neu“), leer ohne. */
  sticker: string
  /** Kleine Zeile über der Überschrift. */
  kicker: string
  titel: string
  /** Höchstens zwei kurze Zeilen. */
  fakten: string[]
  /** Gebäck fürs Bild, aus dem eigenen Sortiment. */
  formen: BildForm[]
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

/** Die Formen aus dem Sortiment, ohne Doppelte; ohne Sortiment die Klassiker. */
export function formenAus(produkte: { form: GebaeckForm }[], anzahl = 3): GebaeckForm[] {
  const formen = [...new Set(produkte.map((p) => p.form).filter((x) => FORMEN.includes(x)))].slice(0, anzahl)
  return formen.length ? formen : (['semmel', 'brezel', 'laib'] as GebaeckForm[]).slice(0, anzahl)
}

export function beitrag(art: BeitragsArt, k: BeitragsKontext, f: Uebersetze): Beitrag {
  const { seite, eingabe, loc } = k
  const e = seite.einstellungen
  const jetzt = k.jetzt ?? new Date()
  const text = (teil: string, werte?: Record<string, string | number>) => f(`social.beitrag.${art}.${teil}`, werte)
  const grund = { art, id: art, layout: LAYOUT[art], sticker: '', fehlt: null, formen: formenAus(seite.produkte) } as const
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
      return { ...grund, sticker: text('sticker'), kicker: text('kicker'), titel: text('titel', werte), fakten: [text('fakt')] }
    }
    case 'neu': {
      const { werte, fehlt } = anlassWerte('neu', seite, { produkt: eingabe.produkt }, loc, jetzt)
      const produkt = seite.produkte.find((p) => p.name === werte.produkt)
      return {
        // Die Beschreibung aus dem Sortiment sagt mehr über ein neues Produkt als die Lieferzeiten.
        ...grund, sticker: text('sticker'), kicker: text('kicker'), titel: werte.produkt, fakten: [produkt?.notiz || k.wann],
        formen: produkt ? [produkt.form] : grund.formen.slice(0, 1), fehlt: fehlt === 'produkt' ? 'produkt' : null,
      }
    }
    case 'liefertag': {
      const tage = liefertageDerWoche(e.liefertage)
      const tag = eingabe.tag !== undefined && (e.liefertage as number[]).includes(eingabe.tag) ? eingabe.tag : (tage[tage.length - 1] ?? 0)
      return { ...grund, sticker: text('sticker'), kicker: text('kicker'), titel: text('titel', { tag: tagName(tag) }), fakten: [k.wann] }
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

/**
 * Was zu einem Fest ins Bild kommt: Layout und Gebäck. Die Zeichnungen stehen für die Jahreszeit, nicht
 * für ein bestimmtes Produkt – deshalb hier fest und nicht aus dem Sortiment.
 */
const SAISON_BILD: Record<string, { layout: Layout; formen: BildForm[] }> = {
  valentinstag: { layout: 'papier', formen: ['linzer'] },
  fasching: { layout: 'plakat', formen: ['krapfen', 'krapfen', 'krapfen'] },
  fastenzeit: { layout: 'papier', formen: ['brezel'] },
  ostern: { layout: 'papier', formen: ['pinze', 'zopf', 'pinze'] },
  muttertag: { layout: 'plakat', formen: ['zopf', 'semmel', 'linzer'] },
  allerheiligen: { layout: 'papier', formen: ['zopf'] },
  martini: { layout: 'plakat', formen: ['semmel', 'brezel', 'zopf'] },
  advent: { layout: 'plakat', formen: ['linzer', 'zopf', 'linzer'] },
  nikolaus: { layout: 'papier', formen: ['zopf', 'schnecke', 'brezel'] },
  weihnachten: { layout: 'plakat', formen: ['zopf', 'linzer', 'semmel'] },
  silvester: { layout: 'plakat', formen: ['brezel', 'zopf', 'brezel'] },
}

/** Ein Beitrag zu einem Fest aus dem Werbekalender (Ostern, Advent, …), mit dem nächsten Datum. */
export function saisonBeitrag(schluessel: string, k: BeitragsKontext, f: Uebersetze): Beitrag {
  const tag = naechstesMal(schluessel, wandzeit(k.jetzt ?? new Date()))
  const datum = tag ? datumKurz(tag, k.loc) : ''
  const text = (teil: string) => f(`social.saison.${schluessel}.${teil}`, { datum, schluss: k.schluss })
  const bild = SAISON_BILD[schluessel] ?? { layout: 'plakat', formen: formenAus(k.seite.produkte) }
  return {
    art: 'saison', id: schluessel, layout: bild.layout, formen: bild.formen, fehlt: null,
    sticker: text('sticker'), kicker: text('kicker'), titel: text('titel'), fakten: [text('fakt')],
  }
}
