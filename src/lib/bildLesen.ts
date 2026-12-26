// Ein Bild aus der Dateiauswahl lesen, egal in welchem Format das Handy es gemacht hat. Hochgeladen wird
// ohnehin nie die Datei selbst, sondern ein neu gezeichnetes JPEG, WebP oder PNG – das Format der Vorlage
// ist also gleich. Was der Browser selbst lesen kann, liest er; iPhones speichern Fotos aber als HEIC, und das
// können nur Safari und neuere Macs. Für alle anderen gibt es einen Decoder (libheif als WebAssembly), der
// erst nachgeladen wird, wenn wirklich ein HEIC-Foto kommt: Er ist gut 3 MB groß.
// heic-to (mit libheif) steht unter LGPL-3.0: Es bleibt deshalb eine eigene, unveränderte Datei (eigener Chunk,
// nicht im Offline-Speicher), und der Lizenztext liegt unter /lizenzen/heic-to.txt.

/** Für `accept` an jeder Bildauswahl: alle Bilder, und HEIC ausdrücklich, weil Windows es nicht als Bild kennt. */
export const BILD_AUSWAHL = 'image/*,.heic,.heif'

/** Größer ist kein Foto, sondern ein Versehen; die Grenze schützt nur den Speicher des Geräts. */
export const MAX_VORLAGE = 50 * 1024 * 1024

/** HEIC/HEIF an Typ, Endung oder an der Kennung in der Datei – Windows liefert oft gar keinen Typ. */
async function istHeic(datei: Blob): Promise<boolean> {
  if (/^image\/hei[cf]/.test(datei.type)) return true
  if ('name' in datei && /[.]hei[cf]$/i.test(String(datei.name))) return true
  const kopf = new TextDecoder().decode(await datei.slice(4, 12).arrayBuffer())
  return /^ftyp(heic|heix|hevc|hevx|heim|heis|mif1|msf1)/.test(kopf)
}

/** Ein gelesenes Bild; beides kann ein Canvas zeichnen. */
export type Gelesen = ImageBitmap | HTMLImageElement

/** Breite und Höhe, wie es gezeichnet wird (bei HTMLImageElement die natürliche Größe, schon gedreht). */
export const groesse = (b: Gelesen) => ('naturalWidth' in b ? { breite: b.naturalWidth, hoehe: b.naturalHeight } : { breite: b.width, hoehe: b.height })

/** Über ein <img>: der älteste Weg, den jeder Browser kann; EXIF-Drehung beachtet er von selbst (image-orientation). */
function alsImg(datei: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(datei)
  const bild = new Image()
  bild.decoding = 'async'
  bild.src = url
  return bild.decode().then(() => bild).finally(() => URL.revokeObjectURL(url))
}

/**
 * Das Bild, schon richtig gedreht (EXIF bei Handyfotos). Mehrere Wege nacheinander, weil nicht jeder Browser jeden
 * kann: createImageBitmap mit Drehung, ohne Optionen (manche lehnen die ab), über ein <img>, zuletzt der HEIC-Decoder.
 * Wirft `zu-gross` bei einer riesigen Datei und `unlesbar`, wenn es kein Bild ist.
 */
export async function leseBild(datei: Blob): Promise<Gelesen> {
  if (datei.size > MAX_VORLAGE) throw new Error('zu-gross')
  const wege: (() => Promise<Gelesen>)[] = [
    () => createImageBitmap(datei, { imageOrientation: 'from-image' }),
    () => createImageBitmap(datei),
    () => alsImg(datei),
  ]
  for (const weg of wege) {
    const bild = await weg().catch(() => null)
    if (bild && groesse(bild).breite > 0) return bild
  }
  if (!(await istHeic(datei))) throw new Error('unlesbar')
  try {
    const { heicTo } = await import('heic-to')
    return await heicTo({ blob: datei, type: 'bitmap', options: { imageOrientation: 'from-image' } })
  } catch (fehler) {
    console.warn('HEIC nicht gelesen', fehler)
    throw new Error('unlesbar')
  }
}

/**
 * Zeichnet das Bild auf eine Leinwand, deren lange Seite höchstens `langeSeite` Pixel misst (nie größer als das
 * Original), und gibt Bitmaps danach frei. Ohne 2D-Kontext (zu wenig Speicher, sehr alte Browser) „unlesbar“.
 */
export function zeichneVerkleinert(bild: Gelesen, langeSeite: number): HTMLCanvasElement {
  const { breite, hoehe } = groesse(bild)
  const k = Math.min(1, langeSeite / Math.max(breite, hoehe))
  const leinwand = document.createElement('canvas')
  leinwand.width = Math.max(1, Math.round(breite * k))
  leinwand.height = Math.max(1, Math.round(hoehe * k))
  const g = leinwand.getContext('2d')
  if (!g) throw new Error('unlesbar')
  g.imageSmoothingQuality = 'high'
  g.drawImage(bild, 0, 0, leinwand.width, leinwand.height)
  if ('close' in bild) bild.close()
  return leinwand
}
