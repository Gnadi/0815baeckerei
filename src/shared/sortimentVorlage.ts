import type { Allergen, GebaeckForm } from './typen'

// Ein Grundsortiment, damit eine neue Bäckerei nicht jedes Gebäck einzeln eintippen muss.
// Preise, Mengen und Allergene sind nur Vorschläge: Allergene hängen am Rezept, und dafür
// haftet die Bäckerei. Deshalb landet alles aus der Vorlage pausiert im Sortiment und kommt
// erst auf den Zettel, wenn jemand es geöffnet, geprüft und eingeschaltet hat.

export interface VorlagenGebaeck {
  /** Stabil, damit die Auswahl erkennt, was schon übernommen ist. */
  schluessel: string
  name: { de: string; en: string }
  notiz: { de: string; en: string }
  preis: number
  form: GebaeckForm
  kontingent: number
  allergene: Allergen[]
}

export const SORTIMENT_VORLAGE: VorlagenGebaeck[] = [
  { schluessel: 'kaisersemmel', name: { de: 'Kaisersemmel', en: 'Kaiser roll' }, notiz: { de: 'handgeschlagen, resch', en: 'hand-shaped, crisp' }, preis: 0.55, form: 'semmel', kontingent: 100, allergene: ['A'] },
  { schluessel: 'kornspitz', name: { de: 'Kornspitz', en: 'Seeded rye roll' }, notiz: { de: 'mit Roggen und Saaten', en: 'with rye and seeds' }, preis: 0.95, form: 'dinkel', kontingent: 60, allergene: ['A'] },
  { schluessel: 'dinkelweckerl', name: { de: 'Dinkelweckerl', en: 'Spelt roll' }, notiz: { de: 'aus Dinkelmehl', en: 'made with spelt flour' }, preis: 0.9, form: 'dinkel', kontingent: 60, allergene: ['A'] },
  { schluessel: 'mohnflesserl', name: { de: 'Mohnflesserl', en: 'Poppy seed plait' }, notiz: { de: 'geflochten, mit Mohn', en: 'plaited, with poppy seeds' }, preis: 0.85, form: 'flesserl', kontingent: 50, allergene: ['A'] },
  { schluessel: 'salzstangerl', name: { de: 'Salzstangerl', en: 'Salt stick' }, notiz: { de: 'mit Kümmel und Salz', en: 'with caraway and salt' }, preis: 0.8, form: 'dinkel', kontingent: 50, allergene: ['A'] },
  { schluessel: 'laugenbrezel', name: { de: 'Laugenbrezel', en: 'Pretzel' }, notiz: { de: 'mit grobem Salz', en: 'with coarse salt' }, preis: 1.2, form: 'brezel', kontingent: 40, allergene: ['A'] },
  { schluessel: 'butterkipferl', name: { de: 'Butterkipferl', en: 'Butter croissant' }, notiz: { de: 'mit Butter, flaumig', en: 'made with butter, fluffy' }, preis: 1.4, form: 'schnecke', kontingent: 40, allergene: ['A', 'C', 'G'] },
  { schluessel: 'bauernbrot', name: { de: 'Bauernbrot', en: 'Farmhouse loaf' }, notiz: { de: 'Roggenmischbrot, 1 kg', en: 'rye and wheat, 1 kg' }, preis: 4.9, form: 'laib', kontingent: 20, allergene: ['A'] },
  { schluessel: 'vollkornbrot', name: { de: 'Vollkornbrot', en: 'Wholegrain loaf' }, notiz: { de: 'mit Sauerteig, 750 g', en: 'sourdough, 750 g' }, preis: 5.2, form: 'laib', kontingent: 15, allergene: ['A'] },
  { schluessel: 'germzopf', name: { de: 'Germzopf', en: 'Sweet plaited loaf' }, notiz: { de: 'süß, mit Hagelzucker', en: 'sweet, with pearl sugar' }, preis: 4.5, form: 'zopf', kontingent: 10, allergene: ['A', 'C', 'G'] },
  { schluessel: 'zimtschnecke', name: { de: 'Zimtschnecke', en: 'Cinnamon roll' }, notiz: { de: 'mit Zimt und Zucker', en: 'with cinnamon and sugar' }, preis: 2.6, form: 'schnecke', kontingent: 30, allergene: ['A', 'C', 'G'] },
  { schluessel: 'topfengolatsche', name: { de: 'Topfengolatsche', en: 'Quark pastry' }, notiz: { de: 'Plunder mit Topfenfülle', en: 'Danish pastry with quark filling' }, preis: 2.4, form: 'linzer', kontingent: 30, allergene: ['A', 'C', 'G'] },
  { schluessel: 'linzerschnitte', name: { de: 'Linzer Schnitte', en: 'Linzer slice' }, notiz: { de: 'mit Ribiselmarmelade', en: 'with redcurrant jam' }, preis: 2.2, form: 'linzer', kontingent: 20, allergene: ['A', 'C', 'G', 'H'] },
]

/** Das Gebäck in der Sprache der Bäckerei, wie es ins Sortiment geschrieben wird – pausiert. */
export function ausVorlage(v: VorlagenGebaeck, sprache: 'de' | 'en', reihenfolge: number) {
  return {
    name: v.name[sprache], notiz: v.notiz[sprache], preis: v.preis, form: v.form, kontingent: v.kontingent,
    allergene: [...v.allergene], reihenfolge, aktiv: false, nurFirmen: false,
  }
}

/** Steht es schon im Sortiment? Verglichen wird der Name, ohne Groß- und Kleinschreibung. */
export const schonDa = (v: VorlagenGebaeck, namen: string[]) =>
  namen.some((n) => [v.name.de, v.name.en].some((x) => x.toLowerCase() === n.trim().toLowerCase()))
