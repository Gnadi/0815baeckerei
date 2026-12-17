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

/**
 * Das Bild als ImageBitmap, schon richtig gedreht (EXIF bei Handyfotos). Wirft `unlesbar`, wenn es kein Bild ist,
 * und `zu-gross` bei einer riesigen Datei.
 */
export async function leseBild(datei: Blob): Promise<ImageBitmap> {
  if (datei.size > MAX_VORLAGE) throw new Error('zu-gross')
  const direkt = await createImageBitmap(datei, { imageOrientation: 'from-image' }).catch(() => null)
  if (direkt) return direkt
  if (!(await istHeic(datei))) throw new Error('unlesbar')
  try {
    const { heicTo } = await import('heic-to')
    return await heicTo({ blob: datei, type: 'bitmap', options: { imageOrientation: 'from-image' } })
  } catch (fehler) {
    console.warn('HEIC nicht gelesen', fehler)
    throw new Error('unlesbar')
  }
}
