import { trenneHausnummer } from '../shared/bestellung'

// Nachschlagen im Österreichischen Adressregister: eine Datei je Postleitzahl, erzeugt von scripts/adressregister.mjs,
// geladen von services/adressen.ts. Gesucht wird hier im Browser; verschickt wird dabei keine Adresse, nur
// die Postleitzahl steht im Namen der Datei, und die liegt bei uns.

/** Meter in einer Ebene für ganz Österreich – nur für Abstände, keine geografischen Koordinaten. */
export type Punkt = readonly [number, number]

interface Strasse {
  /** „12a“ → Lage */
  haeuser: Map<string, Punkt>
}

export interface Adressblatt {
  /** Stichtag der Daten, „01.10.2026“ – gehört zur vorgeschriebenen Quellenangabe. */
  stand: string
  /** Derselbe Name kann im Gebiet einer Postleitzahl mehrmals vorkommen („Dorfstraße“ in zwei Gemeinden). */
  strassen: Map<string, Strasse[]>
}

/**
 * Großzügiger als strassenSchluessel (touren.ts): Kundschaft lässt Punkte, Bindestriche und Umlaute weg
 * („Dr Karl Renner Str.“ für „Dr.-Karl-Renner-Straße“), das Register schreibt alles aus.
 */
export const registerName = (strasse: string) => strasse.toLowerCase()
  .replace(/ß/g, 'ss').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue')
  .normalize('NFD').replace(/^st\.?\s/, 'sankt ').replace(/[^a-z0-9]/g, '').replace(/str$/, 'strasse')

/** „12 A/3/7“ → „12a“: Stiege und Tür liegen im selben Haus. */
const hausnummer = (nr: string) => {
  const t = /^\D*0*(\d+)\s*([a-z](?![a-z]))?/i.exec(nr)
  return t ? `${t[1]}${(t[2] ?? '').toLowerCase()}` : ''
}

/** Liest eine Datei aus public/adressen/; null, wenn sie nicht so aussieht. */
export function leseAdressblatt(roh: unknown): Adressblatt | null {
  const d = (typeof roh === 'object' && roh !== null ? roh : {}) as Record<string, unknown>
  if (typeof d.stand !== 'string' || typeof d.raster !== 'number' || !Array.isArray(d.strassen)) return null
  const strassen = new Map<string, Strasse[]>()
  for (const s of d.strassen) {
    if (!Array.isArray(s) || typeof s[0] !== 'string' || typeof s[1] !== 'string') continue
    const haeuser = new Map<string, Punkt>()
    let [x, y] = [0, 0]
    // Jedes Haus steht als Abstand zum vorigen; das hält die Dateien klein.
    for (const teil of s[1].split(' ')) {
      const [nr, dx, dy] = teil.split(',')
      x += Number(dx)
      y += Number(dy)
      if (!Number.isFinite(x) || !Number.isFinite(y)) break
      haeuser.set(nr, [x * d.raster, y * d.raster])
    }
    if (haeuser.size === 0) continue
    const k = registerName(s[0])
    strassen.set(k, [...(strassen.get(k) ?? []), { haeuser }])
  }
  return { stand: d.stand, strassen }
}

export const abstand = (a: Punkt, b: Punkt) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** Das Haus selbst, sonst dieselbe Nummer ohne Buchstaben, sonst die nächstgelegene Nummer der Straße. */
function haus(s: Strasse, nr: string): { punkt: Punkt; genau: boolean } {
  const genau = s.haeuser.get(nr) ?? s.haeuser.get(String(parseInt(nr)))
  if (genau) return { punkt: genau, genau: true }
  // Dieselbe Straßenseite (gerade, ungerade) geht bei gleichem Abstand vor. Ohne Nummer: die Mitte der Liste.
  const alle = [...s.haeuser]
  const n = parseInt(nr)
  if (!Number.isFinite(n)) return { punkt: alle[Math.floor(alle.length / 2)][1], genau: false }
  const guete = (k: string) => Math.abs(parseInt(k) - n) + ((parseInt(k) - n) % 2 ? 0.5 : 0)
  return { punkt: alle.reduce((a, b) => (guete(b[0]) < guete(a[0]) ? b : a))[1], genau: false }
}

/**
 * Wo eine Adresse liegt, oder null, wenn es die Straße dort nicht gibt. Bei gleichnamigen Straßen zählt zuerst, wo es
 * die Hausnummer gibt, dann die Nähe zu `nahe` (der Bäckerei).
 */
export function findeAdresse(blatt: Adressblatt, strasse: string, nr: string, nahe: Punkt | null = null): Punkt | null {
  const g = trenneHausnummer(strasse, nr)
  const kandidaten = (blatt.strassen.get(registerName(g.strasse)) ?? []).map((s) => haus(s, hausnummer(g.hausnummer)))
  if (kandidaten.length === 0) return null
  const beste = kandidaten.some((k) => k.genau) ? kandidaten.filter((k) => k.genau) : kandidaten
  return beste.reduce((a, b) => (nahe && abstand(b.punkt, nahe) < abstand(a.punkt, nahe) ? b : a)).punkt
}
