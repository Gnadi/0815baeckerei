import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Der Emulator prüft keine Indizes: Fehlt einer, fällt das erst in Produktion auf („requires an index“).
// Dieser Test hält firestore.indexes.json und die Abfragen in functions/src und src/services zusammen.

interface Index { collectionGroup: string; fields: { fieldPath: string }[] }
interface Override { collectionGroup: string; fieldPath: string; indexes: unknown[] }
const datei = JSON.parse(readFileSync('firestore.indexes.json', 'utf8')) as { indexes: Index[]; fieldOverrides: Override[] }

const quellen = ['functions/src', 'src/services'].flatMap((ordner) =>
  readdirSync(ordner).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).map((f) => readFileSync(join(ordner, f), 'utf8')))

/**
 * Jede Abfrage, die Gleichheit mit einem Bereich oder einer Sortierung auf einem anderen Feld verbindet, braucht
 * einen zusammengesetzten Index. Kommt eine dazu, gehört sie hier und in firestore.indexes.json hinein.
 */
const ZUSAMMENGESETZT: { sammlung: string; felder: string[]; wo: string }[] = [
  { sammlung: 'bestellungen', felder: ['baeckereiId', 'liefertag'], wo: 'Übersicht, Auswertung (src/services/bestellungen.ts), Löschen' },
  { sammlung: 'bestellungen', felder: ['aboId', 'liefertag'], wo: 'kommende Bestellungen eines Abos (functions/src/abo.ts)' },
  { sammlung: 'bestellungen', felder: ['firmaId', 'liefertag'], wo: 'offene Bestellungen einer Firma (functions/src/firmen.ts)' },
  { sammlung: 'bestellungen', felder: ['baeckereiId', 'zahlung', 'liefertag'], wo: 'Monatsaufstellung der Firmen (src/services/bestellungen.ts)' },
  { sammlung: 'abos', felder: ['status', 'pruefenAb'], wo: 'fällige Abos (functions/src/abo.ts)' },
]

describe('Firestore-Indizes', () => {
  it('jede zusammengesetzte Abfrage hat ihren Index', () => {
    for (const z of ZUSAMMENGESETZT) {
      const da = datei.indexes.some((i) => i.collectionGroup === z.sammlung && i.fields.map((f) => f.fieldPath).join() === z.felder.join())
      expect(da, `${z.sammlung}(${z.felder.join(', ')}) für ${z.wo}`).toBe(true)
    }
    expect(datei.indexes).toHaveLength(ZUSAMMENGESETZT.length)
  })

  it('kein abgefragtes Feld ist vom Index ausgenommen', () => {
    // Ausgenommene Felder (fieldOverrides ohne Indizes) sparen Schreibkosten – abfragen lassen sie sich nicht mehr.
    const abgefragt = new Set(quellen.flatMap((q) => [...q.matchAll(/where\(\s*'([\w.]+)'/g)].map((m) => m[1])))
    expect(abgefragt.size).toBeGreaterThan(10)
    // Der Test kennt die Sammlung einer Abfrage nicht; gleichnamige Felder anderer Sammlungen stehen deshalb hier.
    const andereSammlung: Record<string, string> = { ablauf: 'abgefragt wird einladungen.ablauf, ausgenommen sind drossel und belegung (TTL)' }
    const ausgenommen = datei.fieldOverrides.filter((o) => o.indexes.length === 0 && !andereSammlung[o.fieldPath]).map((o) => o.fieldPath)
    for (const feld of ausgenommen) {
      const betroffen = [...abgefragt].filter((a) => a === feld || a.startsWith(`${feld}.`))
      expect(betroffen, `${feld} ist ausgenommen, wird aber abgefragt`).toEqual([])
    }
  })

  it('jede Bereichsabfrage auf einem zweiten Feld steht in der Liste', () => {
    // Grob, aber wirksam: eine Kette mit Gleichheit und danach einem Bereich in derselben Zeile.
    const ketten = quellen.flatMap((q) => [...q.matchAll(/where\(\s*'([\w.]+)',\s*'(?:==|in)'[^\n]*?where\(\s*'([\w.]+)',\s*'(?:<|<=|>|>=)'/g)].map((m) => [m[1], m[2]].join()))
    const bekannt = new Set(ZUSAMMENGESETZT.map((z) => z.felder.join()))
    for (const k of ketten) expect(bekannt.has(k), k).toBe(true)
  })
})
