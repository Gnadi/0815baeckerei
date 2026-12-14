import { datumKurz, wochentag } from './format'
import { kommendeSchliesszeiten } from './liefertage'
import type { BaeckereiSeite } from './typen'
import { ausSchluessel, wandzeit } from './zeit'

// Anlässe für Werbung: derselbe Grund, einmal formuliert, für Flyer, Aushang und später Bilder und
// Beiträge. Die Texte stehen in den Übersetzungen (verwaltung.json, werbung.anlaesse.<id>) in der
// Sprache der Bäckerei; hier stehen nur die Werte, die eingesetzt werden. Alles kommt aus der
// veröffentlichten Seite – nichts, was nicht ohnehin öffentlich ist.

export const ANLAESSE = ['allgemein', 'abo', 'neu', 'gebiet', 'urlaub', 'bewertung'] as const
export type Anlass = (typeof ANLAESSE)[number]

/** Auf Papier gibt es keinen Link zum Antippen: Die Bitte um eine Bewertung gibt es nur digital. */
export const ANLAESSE_DRUCK: readonly Anlass[] = ANLAESSE.filter((a) => a !== 'bewertung')

/** Was die Bäckerei zum Anlass noch angibt (alles optional, mit sinnvollem Vorschlag). */
export interface AnlassEingabe {
  /** Anlass „neu“: Name des Gebäcks. */
  produkt?: string
  /** Anlass „gebiet“: die neue Postleitzahl bzw. der Ortsteil. */
  ort?: string
}

/** Welche zusätzliche Angabe ein Anlass braucht. */
export const EINGABE_FUER: Record<Anlass, 'produkt' | 'ort' | null> = {
  allgemein: null, abo: null, neu: 'produkt', gebiet: 'ort', urlaub: null, bewertung: null,
}

export interface AnlassWerte {
  /** Werte zum Einsetzen in den Text; nie leer, damit kein „{{…}}“ auf dem Zettel landet. */
  werte: Record<string, string>
  /** Fehlt etwas, das die Bäckerei erst eintragen muss (z. B. kein Betriebsurlaub eingetragen)? */
  fehlt: 'urlaub' | 'produkt' | 'google' | null
}

/**
 * Die Werte zu einem Anlass. Ohne Eingabe gibt es einen Vorschlag aus den Daten der Bäckerei:
 * das erste Gebäck, die zuletzt eingetragene Postleitzahl, der nächste Betriebsurlaub.
 */
export function anlassWerte(
  anlass: Anlass,
  seite: Pick<BaeckereiSeite, 'einstellungen' | 'produkte' | 'kanaele'>,
  eingabe: AnlassEingabe,
  loc: string,
  jetzt: Date = new Date(),
): AnlassWerte {
  const e = seite.einstellungen
  switch (anlass) {
    case 'neu': {
      const name = (eingabe.produkt ?? '').trim() || seite.produkte[0]?.name || ''
      return { werte: { produkt: name }, fehlt: name ? null : 'produkt' }
    }
    case 'gebiet': {
      const ort = (eingabe.ort ?? '').trim() || e.liefergebiet.plz[e.liefergebiet.plz.length - 1] || ''
      return { werte: { ort }, fehlt: null }
    }
    case 'abo': {
      // Der letzte Liefertag der Woche (meist Samstag) als Beispiel: „jeden Samstag frische Semmeln“.
      const tag = [...e.liefertage].sort((x, y) => ((x + 6) % 7) - ((y + 6) % 7)).pop() ?? 6
      return { werte: { wochentag: wochentag(new Date(2026, 10, 1 + tag), loc) }, fehlt: null }
    }
    case 'urlaub': {
      const z = kommendeSchliesszeiten(wandzeit(jetzt), e, 1)[0]
      const von = z && ausSchluessel(z.von)
      const bis = z && ausSchluessel(z.bis)
      if (!z || !von || !bis) return { werte: { von: '', bis: '' }, fehlt: 'urlaub' }
      const tag = (d: Date) => datumKurz(d, loc)
      return { werte: { von: tag(von), bis: tag(bis) }, fehlt: null }
    }
    case 'bewertung': {
      // Der Link zum Bewertungsformular kommt aus „Eure Kanäle“; ohne ihn gibt es nichts, wohin die Bitte führt.
      const link = seite.kanaele.google
      return { werte: { link }, fehlt: link ? null : 'google' }
    }
    default:
      return { werte: {}, fehlt: null }
  }
}
