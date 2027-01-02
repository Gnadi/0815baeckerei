import { useEffect, useMemo, useState } from 'react'
import { findeAdresse, type Adressblatt, type Punkt } from '../lib/adressregister'
import type { Lagen } from '../lib/touren'
import { ladeAdressblatt } from '../services/adressen'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import type { VerwalteteBestellung } from '../services/pruefeBestellung'

/** Wie weit die Berechnung der Route ist. `fehler`: Es gilt vorerst die Reihenfolge der Straßen. */
export type LagenStand = { art: 'aus' | 'laden' | 'fehler'; lagen: null } | { art: 'da'; lagen: Lagen; stand: string; unbekannt: VerwalteteBestellung[] }

/**
 * Die Lage jeder Lieferadresse und der Bäckerei aus dem Adressregister – Grundlage für die berechnete Route.
 * `bestellungen` muss gemerkt sein (useMemo): Nur wenn sie sich ändern, wird neu gesucht und gerechnet.
 */
export function useLagen(b: VerwalteteBaeckerei, bestellungen: VerwalteteBestellung[]): LagenStand {
  const [blaetter, setBlaetter] = useState<Map<string, Adressblatt | null> | 'fehler' | null>(null)
  const start = b.kontakt
  const plzen = [...new Set([start.plz, ...bestellungen.map((x) => x.adresse.plz)].map((p) => p.trim()))].sort().join(',')

  useEffect(() => {
    if (!b.routeBerechnen) return
    let aktiv = true
    const liste = plzen.split(',')
    Promise.all(liste.map(ladeAdressblatt))
      .then((r) => { if (aktiv) setBlaetter(new Map(liste.map((plz, i) => [plz, r[i]]))) })
      .catch((f: unknown) => { console.warn('Adressregister nicht geladen', f); if (aktiv) setBlaetter('fehler') })
    return () => { aktiv = false }
  }, [b.routeBerechnen, plzen])

  return useMemo(() => {
    if (!b.routeBerechnen) return { art: 'aus', lagen: null }
    if (blaetter === 'fehler') return { art: 'fehler', lagen: null }
    // Kommt mit den Bestellungen eine neue Postleitzahl dazu, fehlt ihr Blatt noch kurz: Das ist „laden“, nicht „unbekannt“.
    if (blaetter === null || plzen.split(',').some((plz) => !blaetter.has(plz))) return { art: 'laden', lagen: null }
    const suche = (plz: string, strasse: string, nr: string, nahe: Punkt | null) => {
      const blatt = blaetter.get(plz.trim())
      return blatt ? findeAdresse(blatt, strasse, nr, nahe) : null
    }
    const von = suche(start.plz, start.strasse, '', null)
    const halte = new Map<string, Punkt>()
    const unbekannt: VerwalteteBestellung[] = []
    for (const x of bestellungen) {
      const p = suche(x.adresse.plz, x.adresse.strasse, x.adresse.hausnummer, von)
      if (p) halte.set(x.id, p)
      else unbekannt.push(x)
    }
    const stand = [...blaetter.values()].find((x) => x)?.stand ?? ''
    return { art: 'da', lagen: { start: von, halte }, stand, unbekannt }
  }, [b.routeBerechnen, blaetter, plzen, bestellungen, start])
}
