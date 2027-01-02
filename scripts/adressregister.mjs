// npm run adressregister [-- pfad/zum/download.zip]
//
// Macht aus dem Österreichischen Adressregister (BEV, Stichtagsdaten, CC BY 4.0) je Postleitzahl eine kleine Datei
// unter public/adressen/. Damit berechnet die Verwaltung Touren im Browser, ohne dass eine Adresse der Kundschaft an
// einen Kartendienst geht, und ohne laufende Kosten. Das Ergebnis liegt im Repository, damit ein Deployment nicht
// vom Server des BEV abhängt. Neue Stichtage gibt es im April und im Oktober; einmal im Jahr genügt.
// Braucht `unzip`. Format der Dateien: src/lib/adressregister.ts.
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

const QUELLE = 'https://data.bev.gv.at/download/Adressregister/Adresse_Relationale_Tabellen_Stichtagsdaten.zip'
const ZIEL = 'public/adressen'
/** Auf fünf Meter genau: Häuser stehen weiter auseinander, und die Dateien werden deutlich kleiner. */
const RASTER = 5

// Bessel-Ellipsoid (MGI) und die drei Meridianstreifen, in denen das Register seine Koordinaten angibt.
const A = 6377397.155
const E2 = 0.006674372230614
const MERIDIAN = { 31254: 10 + 1 / 3, 31255: 13 + 1 / 3, 31256: 16 + 1 / 3 }

/** Gauß-Krüger (MGI, EPSG 31254–31256) → geografische Länge und Breite in Grad, im Datum MGI (nicht WGS84). */
export function gaussKrueger(rw, hw, epsg) {
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2))
  const es = E2 / (1 - E2)
  const mu = (hw + 5_000_000) / (A * (1 - E2 / 4 - (3 * E2 ** 2) / 64 - (5 * E2 ** 3) / 256))
  const p = mu + ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) + ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu)
    + ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) + ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu)
  const t = Math.tan(p) ** 2
  const c = es * Math.cos(p) ** 2
  const w = 1 - E2 * Math.sin(p) ** 2
  const d = rw / (A / Math.sqrt(w))
  const r = (A * (1 - E2)) / w ** 1.5
  const breite = p - ((A / Math.sqrt(w)) * Math.tan(p) / r) * (d ** 2 / 2 - ((5 + 3 * t + 10 * c - 4 * c ** 2 - 9 * es) * d ** 4) / 24)
  const laenge = (d - ((1 + 2 * t + c) * d ** 3) / 6 + ((5 - 2 * c + 28 * t - 3 * c ** 2 + 8 * es + 24 * t ** 2) * d ** 5) / 120) / Math.cos(p)
  return { laenge: MERIDIAN[epsg] + (laenge * 180) / Math.PI, breite: (breite * 180) / Math.PI }
}

/**
 * Eine Ebene für ganz Österreich, in Metern. Die drei Streifen passen sonst nicht aneinander. Nur für Abstände
 * innerhalb einer Zustelltour gedacht (Fehler höchstens gut zwei Prozent), nicht zum Zeichnen auf einer Karte.
 */
export function ebene({ laenge, breite }) {
  return [(laenge - 13.33) * 111_320 * Math.cos((47.6 * Math.PI) / 180), (breite - 47.6) * 111_200]
}

/** Zeilen einer CSV-Datei aus dem ZIP, als Objekte mit den Spaltennamen der Kopfzeile. */
async function* zeilen(zip, datei) {
  const p = spawn('unzip', ['-p', zip, datei], { stdio: ['ignore', 'pipe', 'inherit'] })
  const fertig = new Promise((ok, nein) => p.on('error', nein).on('close', (code) => (code ? nein(new Error(`unzip ${datei}: ${code}`)) : ok())))
  let kopf = null
  for await (const zeile of createInterface({ input: p.stdout.setEncoding('utf8'), crlfDelay: Infinity })) {
    // Kein Feld, das wir brauchen, enthält einen Strichpunkt; Anführungszeichen stehen nur außen.
    const felder = zeile.replace(/^\uFEFF/, '').split(';').map((f) => f.replace(/^"|"$/g, ''))
    if (!kopf) kopf = felder
    else if (felder.length === kopf.length) yield Object.fromEntries(kopf.map((k, i) => [k, felder[i]]))
  }
  await fertig
}

async function baue(zip) {
  const stand = /\d{2}\.\d{2}\.\d{4}/.exec(execFileSync('unzip', ['-p', zip, 'Aktualitaetsstand.txt'], { encoding: 'latin1' }))?.[0]
  if (!stand) throw new Error('Kein Stichtag in Aktualitaetsstand.txt')
  const namen = new Map()
  for await (const s of zeilen(zip, 'STRASSE.csv')) namen.set(s.SKZ, s.STRASSENNAME)

  /** PLZ → Straße (SKZ) → Hausnummer → Punkt im Raster */
  const orte = new Map()
  let anzahl = 0
  for await (const a of zeilen(zip, 'ADRESSE.csv')) {
    if (!a.RW || !a.HAUSNRZAHL1 || !/^\d{4}$/.test(a.PLZ) || !namen.has(a.SKZ)) continue
    if (!orte.has(a.PLZ)) orte.set(a.PLZ, new Map())
    const ort = orte.get(a.PLZ)
    if (!ort.has(a.SKZ)) ort.set(a.SKZ, new Map())
    const nr = `${Number(a.HAUSNRZAHL1)}${a.HAUSNRBUCHSTABE1.toLowerCase()}`
    const strasse = ort.get(a.SKZ)
    // „3“, „3/1“ und „3/2“ sind für die Zustellung dasselbe Haus: die erste zählt.
    if (!strasse.has(nr)) { strasse.set(nr, ebene(gaussKrueger(Number(a.RW), Number(a.HW), a.EPSG)).map((v) => Math.round(v / RASTER))); anzahl++ }
  }

  rmSync(ZIEL, { recursive: true, force: true })
  mkdirSync(ZIEL, { recursive: true })
  for (const [plz, ort] of orte) {
    const strassen = [...ort].map(([skz, haeuser]) => {
      let [x, y] = [0, 0]
      const text = [...haeuser].sort(([a], [b]) => parseInt(a) - parseInt(b) || (a < b ? -1 : 1)).map(([nr, [hx, hy]]) => {
        const teil = `${nr},${hx - x},${hy - y}`
        ;[x, y] = [hx, hy]
        return teil
      }).join(' ')
      return [namen.get(skz), text]
    }).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    writeFileSync(join(ZIEL, `${plz}.json`), JSON.stringify({ stand, raster: RASTER, strassen }))
  }
  writeFileSync(join(ZIEL, 'LIZENZ.txt'), `© Österreichisches Adressregister, Stichtagsdaten vom ${stand}

Quelle: BEV – Bundesamt für Eich- und Vermessungswesen, ${QUELLE}
Lizenz: Creative Commons Namensnennung 4.0 (https://creativecommons.org/licenses/by/4.0/deed.de)
Bearbeitet: nach Postleitzahl aufgeteilt, auf Straße, Hausnummer und Lage gekürzt, Lage auf ${RASTER} m gerundet.
Erzeugt mit scripts/adressregister.mjs.
`)
  console.log(`Adressregister vom ${stand}: ${anzahl} Häuser in ${readdirSync(ZIEL).length - 1} Postleitzahlen → ${ZIEL}`)
}

if (process.argv[1]?.endsWith('adressregister.mjs')) {
  const ordner = mkdtempSync(join(tmpdir(), 'adressregister-'))
  try {
    let zip = process.argv[2]
    if (!zip) {
      zip = join(ordner, 'adressen.zip')
      console.log(`Lade ${QUELLE} (rund 120 MB) …`)
      execFileSync('curl', ['-fsSL', '-o', zip, QUELLE], { stdio: 'inherit' })
    }
    await baue(zip)
  } finally { rmSync(ordner, { recursive: true, force: true }) }
}
