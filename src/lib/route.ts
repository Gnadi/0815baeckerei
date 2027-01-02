import { abstand, type Punkt } from './adressregister'

// Kurze Wege durch viele Halte. Gerechnet wird mit Luftlinie: Straßennetz und Einbahnen kennt die App nicht.
// Für Hausnummern in einem Ort ist das nah genug; liegt ein Fluss oder die Bahn dazwischen, helfen zwei Touren.

/** Ab hier gilt ein Tausch als Verbesserung; verhindert, dass Rundungsfehler endlos hin und her tauschen. */
const SPUERBAR = 0.01

/**
 * Reihenfolge (Indizes in `punkte`) für einen kurzen Weg vom Start durch alle Punkte; ohne Start beginnt er beim
 * ersten. Zuerst immer zum nächsten Halt, dann Strecken umdrehen (2-opt) und kurze Stücke verlegen (Or-opt), bis
 * nichts mehr kürzer wird. Gleiche Eingabe ergibt immer dieselbe Reihenfolge – Ausdruck und Handy müssen passen.
 */
export function kurzerWeg(punkte: Punkt[], start: Punkt | null): number[] {
  if (punkte.length === 0) return []
  const weg: number[] = start ? [] : [0]
  const offen = new Set(punkte.map((_, i) => i))
  weg.forEach((i) => offen.delete(i))
  while (offen.size) {
    const hier = weg.length ? punkte[weg[weg.length - 1]] : start!
    let naechster = -1
    for (const i of offen) if (naechster < 0 || abstand(hier, punkte[i]) < abstand(hier, punkte[naechster])) naechster = i
    weg.push(naechster)
    offen.delete(naechster)
  }

  const fest = start ? 0 : 1
  // Vor dem ersten Halt liegt der Start; nach dem letzten kommt nichts (die Rückfahrt zählt nicht).
  const ort = (w: number[], i: number): Punkt | null => (i < 0 ? start : i < w.length ? punkte[w[i]] : null)
  const strecke = (a: Punkt | null, b: Punkt | null) => (a && b ? abstand(a, b) : 0)
  let besser = true
  while (besser) {
    besser = false
    for (let i = fest; i < weg.length - 1; i++) {
      for (let j = i + 1; j < weg.length; j++) {
        const vorher = strecke(ort(weg, i - 1), ort(weg, i)) + strecke(ort(weg, j), ort(weg, j + 1))
        const nachher = strecke(ort(weg, i - 1), ort(weg, j)) + strecke(ort(weg, i), ort(weg, j + 1))
        if (nachher < vorher - SPUERBAR) {
          weg.splice(i, j - i + 1, ...weg.slice(i, j + 1).reverse())
          besser = true
        }
      }
    }
    for (let laenge = 1; laenge <= 3; laenge++) {
      for (let i = fest; i + laenge <= weg.length; i++) {
        const gewinn = strecke(ort(weg, i - 1), ort(weg, i)) + strecke(ort(weg, i + laenge - 1), ort(weg, i + laenge)) - strecke(ort(weg, i - 1), ort(weg, i + laenge))
        if (gewinn <= SPUERBAR) continue
        const stueck = weg.slice(i, i + laenge)
        const rest = [...weg.slice(0, i), ...weg.slice(i + laenge)]
        for (let z = fest; z <= rest.length; z++) {
          const kosten = strecke(ort(rest, z - 1), punkte[stueck[0]]) + strecke(punkte[stueck[laenge - 1]], ort(rest, z)) - strecke(ort(rest, z - 1), ort(rest, z))
          if (kosten < gewinn - SPUERBAR) {
            rest.splice(z, 0, ...stueck)
            weg.splice(0, weg.length, ...rest)
            besser = true
            break
          }
        }
      }
    }
  }
  return weg
}

/** Länge eines Wegs in Metern, Luftlinie. */
export const weglaenge = (weg: Punkt[]) => weg.slice(1).reduce((s, p, i) => s + abstand(weg[i], p), 0)
