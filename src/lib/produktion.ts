import type { VerwaltetesAbo } from '../services/abos'
import type { VerwalteteBestellung } from '../services/pruefeBestellung'
import { minuten } from '../shared/bereinigen'
import { bestellschluss, istLiefertag } from '../shared/liefertage'
import type { Einstellungen } from '../shared/typen'
import { ausWandText } from '../shared/zeit'
import { erwarteteAbos } from './auswertung'

// Was an einem Liefertag aus dem Ofen muss, und bis wann. Reine Funktionen, damit sie testbar sind.

export interface ProduktionsZeile {
  id: string
  name: string
  /** Vom Zettel und von der Bäckerei eingetragen, also alles außer Firmen. */
  haushalte: number
  firmen: number
  /** Aus laufenden Abos, deren Bestellung für den Tag noch nicht angelegt ist. */
  abos: number
  menge: number
}

export interface Produktion {
  zeilen: ProduktionsZeile[]
  summe: Pick<ProduktionsZeile, 'haushalte' | 'firmen' | 'abos' | 'menge'>
  /** Je Lieferzeit, was dann fertig sein muss; die früheste zuerst. */
  fertig: { zeit: string; gebaeck: { id: string; name: string; menge: number }[] }[]
  /** Bis dahin können sich die Mengen noch ändern, oder null. */
  offenBis: Date | null
}

type Posten = { id: string; name: string; menge: number }

/**
 * Alle Bestellungen eines Tages als Backmenge. `reihenfolge` sind die Gebäck-IDs des Sortiments: So steht die Liste
 * jeden Tag gleich da, und wer vor dem Ofen steht, findet die Semmel immer an derselben Stelle. Was es im Sortiment
 * nicht mehr gibt, kommt am Ende.
 */
export function produktion(tag: Date, jetzt: Date, e: Einstellungen, bestellungen: VerwalteteBestellung[], abos: VerwaltetesAbo[], reihenfolge: string[]): Produktion {
  const gueltig = bestellungen.filter((b) => b.status !== 'storniert')
  const schluss = istLiefertag(tag, e) ? bestellschluss(tag, e) : null
  // Nach dem Bestellschluss legt niemand mehr eine Abo-Bestellung an: Dann ist nichts mehr zu erwarten.
  const erwartet = schluss && schluss > jetzt ? erwarteteAbos(tag, e, bestellungen, abos) : []

  const zeilen = new Map<string, ProduktionsZeile>()
  const zeiten = new Map<string, Map<string, Posten>>()
  const dazu = (p: Posten, zeit: string, woher: 'haushalte' | 'firmen' | 'abos') => {
    const z = zeilen.get(p.id) ?? { id: p.id, name: p.name, haushalte: 0, firmen: 0, abos: 0, menge: 0 }
    zeilen.set(p.id, { ...z, [woher]: z[woher] + p.menge, menge: z.menge + p.menge })
    const um = zeiten.get(zeit) ?? new Map<string, Posten>()
    um.set(p.id, { id: p.id, name: z.name, menge: (um.get(p.id)?.menge ?? 0) + p.menge })
    zeiten.set(zeit, um)
  }
  for (const b of gueltig) for (const p of b.positionen) dazu(p, b.zeit, b.firma ? 'firmen' : 'haushalte')
  for (const a of erwartet) for (const p of a.positionen) dazu(p, a.zeit, 'abos')

  const platz = new Map(reihenfolge.map((id, i) => [id, i]))
  const sortiert = <T extends { id: string; name: string }>(liste: Iterable<T>) =>
    [...liste].sort((a, b) => (platz.get(a.id) ?? reihenfolge.length) - (platz.get(b.id) ?? reihenfolge.length) || a.name.localeCompare(b.name, 'de'))
  const liste = sortiert(zeilen.values())
  const summe = (feld: 'haushalte' | 'firmen' | 'abos' | 'menge') => liste.reduce((s, z) => s + z[feld], 0)

  // Firmen haben einen eigenen Bestellschluss, der nach dem des Zettels liegen kann.
  const schluesse = [schluss, ...gueltig.filter((b) => b.firma && b.status === 'neu').map((b) => ausWandText(b.bestellschluss))]
    .filter((d): d is Date => d !== null && d > jetzt)
  return {
    zeilen: liste,
    summe: { haushalte: summe('haushalte'), firmen: summe('firmen'), abos: summe('abos'), menge: summe('menge') },
    fertig: [...zeiten].sort(([a], [b]) => (minuten(a || '0:00') || 0) - (minuten(b || '0:00') || 0)).map(([zeit, um]) => ({ zeit, gebaeck: sortiert(um.values()) })),
    offenBis: schluesse.length ? new Date(Math.max(...schluesse.map((d) => d.getTime()))) : null,
  }
}

/** Die Bestellungen, zu denen ein Lieferschein gehört: eine je Firma und Lieferort. */
export const lieferscheinBestellungen = (bestellungen: VerwalteteBestellung[]) => bestellungen.filter((b) => b.firma && b.status !== 'storniert')
