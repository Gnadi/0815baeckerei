import type { VerwalteteBestellung } from '../services/pruefeBestellung'
import { betragFeld } from '../shared/format'
import { LOESCHFRISTEN } from '../shared/fristen'
import { tagSchluessel } from '../shared/zeit'
import { csvDatei } from './tour'

// Was eine Firma in einem Monat bekommen hat – die Vorlage für die Rechnung, die die Bäckerei selbst schreibt.
// Gerechnet wird mit den Preisen in den Bestellungen: Sie galten bei der Lieferung, die Preisliste kann heute anders sein.

/** Ein Monat als „2026-12“. */
export type Monat = string

/**
 * Die Monate zur Auswahl, der laufende zuerst. Nur so viele, wie noch vollständig da sind: Ältere Bestellungen
 * löscht die Nacht-Function (functions/src/aufraeumen.ts), und ein angebrochener Monat ergäbe eine zu kleine Rechnung.
 * Einer weniger als die Frist, weil deren Grenze am Monatsende ein paar Tage in den ältesten Monat hineinreichen kann.
 */
export const monate = (heute: Date): Monat[] =>
  Array.from({ length: LOESCHFRISTEN.bestellungenMonate - 1 }, (_, i) => tagSchluessel(new Date(heute.getFullYear(), heute.getMonth() - i, 1)).slice(0, 7))

export const ersterTag = (m: Monat) => new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, 1)
export function spanneVon(m: Monat): { von: string; bis: string } {
  const d = ersterTag(m)
  return { von: tagSchluessel(d), bis: tagSchluessel(new Date(d.getFullYear(), d.getMonth() + 1, 0)) }
}

export interface RechnungsZeile { id: string; name: string; preis: number; menge: number; betrag: number }

export interface Aufstellung {
  firma: { id: string; name: string }
  lieferungen: VerwalteteBestellung[]
  /** Je Gebäck und Preis eine Zeile: Hat sich der Preis im Monat geändert, sind es zwei. */
  zeilen: RechnungsZeile[]
  orte: { name: string; lieferungen: number; betrag: number }[]
  stueck: number
  betrag: number
  /** Im selben Monat noch bestellt, aber erst nach heute: nicht in der Summe. */
  geplant: { lieferungen: number; betrag: number }
  /** Nicht als geliefert abgehakt – nur gezählt, wenn die Bäckerei sonst abhakt. */
  nichtAbgehakt: number
}

// In Cent summiert: 0,1 + 0,2 soll auf einer Abrechnung genau 0,30 sein.
const cent = (n: number) => Math.round(n * 100)
const summe = (werte: number[]) => werte.reduce((s, n) => s + cent(n), 0) / 100
const ortName = (b: VerwalteteBestellung) => b.firma?.ort || `${b.adresse.strasse} ${b.adresse.hausnummer}`

/** Je Firma eine Aufstellung, nach Namen sortiert. `heute` ist der Tagesschlüssel der Wanduhr. */
export function aufstellungen(bestellungen: VerwalteteBestellung[], heute: string): Aufstellung[] {
  const jeFirma = new Map<string, VerwalteteBestellung[]>()
  for (const b of bestellungen) {
    if (!b.firma || b.status === 'storniert') continue
    jeFirma.set(b.firma.id, [...(jeFirma.get(b.firma.id) ?? []), b])
  }
  return [...jeFirma].map(([id, alle]) => {
    const sortiert = [...alle].sort((a, b) => a.liefertag.localeCompare(b.liefertag) || ortName(a).localeCompare(ortName(b), 'de'))
    const lieferungen = sortiert.filter((b) => b.liefertag <= heute)
    const spaeter = sortiert.filter((b) => b.liefertag > heute)

    const zeilen = new Map<string, RechnungsZeile>()
    for (const p of lieferungen.flatMap((b) => b.positionen)) {
      const schluessel = `${p.id}:${cent(p.preis)}`
      const menge = (zeilen.get(schluessel)?.menge ?? 0) + p.menge
      // Der Name ist der zuletzt verwendete: So heißt das Gebäck jetzt.
      zeilen.set(schluessel, { id: p.id, name: p.name, preis: p.preis, menge, betrag: (cent(p.preis) * menge) / 100 })
    }
    const orte = [...new Set(lieferungen.map(ortName))].map((name) => {
      const hier = lieferungen.filter((b) => ortName(b) === name)
      return { name, lieferungen: hier.length, betrag: summe(hier.map((b) => b.gesamt)) }
    })
    const abgehakt = lieferungen.filter((b) => b.status === 'geliefert').length
    return {
      // Der zuletzt verwendete Name. Hat die Bäckerei die Kundendaten gelöscht, ist er leer: Dann steht ein Strich da
      // statt einer namenlosen Karte, abgerechnet werden kann trotzdem.
      firma: { id, name: sortiert.filter((b) => b.firma?.name).at(-1)?.firma?.name ?? '–' },
      lieferungen, orte,
      zeilen: [...zeilen.values()].sort((a, b) => a.name.localeCompare(b.name, 'de') || a.preis - b.preis),
      stueck: lieferungen.flatMap((b) => b.positionen).reduce((s, p) => s + p.menge, 0),
      betrag: summe(lieferungen.map((b) => b.gesamt)),
      geplant: { lieferungen: spaeter.length, betrag: summe(spaeter.map((b) => b.gesamt)) },
      nichtAbgehakt: abgehakt ? lieferungen.length - abgehakt : 0,
    }
  }).sort((a, b) => a.firma.name.localeCompare(b.firma.name, 'de'))
}

/**
 * Eine Zeile je Gebäck und Lieferung, ohne Summenzeile: So lässt sich die Datei in Excel filtern und in ein
 * Rechnungsprogramm übernehmen. Der Liefertag steht als 2026-12-31 da, das liest Excel in jeder Sprache als Datum.
 */
export const aufstellungCsv = (liste: Aufstellung[], kopf: string) => csvDatei(kopf, liste.flatMap((a) => a.lieferungen.flatMap((b) => b.positionen.map((p) => [
  a.firma.name, b.liefertag, b.nummer, ortName(b), p.name, p.menge, betragFeld(p.preis, 'de-AT'), betragFeld((cent(p.preis) * p.menge) / 100, 'de-AT'),
]))))
