import { doc, firestore, updateDoc } from '../config/firestore'
import { deleteObject, firebaseStorage, getDownloadURL, ref, uploadBytes } from '../config/storage'
import { groesse, leseBild } from '../lib/bildLesen'
import { PAPIER } from '../shared/farbe'
import type { Auftritt } from './pruefeBaeckerei'

// Logo und Farbe einer Bäckerei. Das Bild wird im Browser verkleinert und neu gespeichert,
// bevor es hochgeht: kleiner, schneller geladen – und Metadaten wie GPS aus Handyfotos fallen
// dabei weg. Deshalb ist auch jedes Format recht, das sich lesen lässt (lib/bildLesen.ts, auch HEIC):
// In Storage landet immer WebP oder PNG. In Firestore steht nur der Pfad; die öffentliche URL baut die Spiegel-Function.

export const MAX_SEITE = 512
export const MAX_GROESSE = 1024 * 1024
export type LogoFehler = 'zu-gross' | 'unlesbar'

/** Verkleinert auf höchstens MAX_SEITE Pixel; WebP, wo der Browser es kann, sonst PNG. */
export async function verkleinere(datei: Blob): Promise<Blob> {
  const bild = await leseBild(datei)
  const { breite, hoehe } = groesse(bild)
  const faktor = Math.min(1, MAX_SEITE / Math.max(breite, hoehe))
  const leinwand = document.createElement('canvas')
  leinwand.width = Math.max(1, Math.round(breite * faktor))
  leinwand.height = Math.max(1, Math.round(hoehe * faktor))
  leinwand.getContext('2d')!.drawImage(bild, 0, 0, leinwand.width, leinwand.height)
  const als = (typ: string) => new Promise<Blob | null>((fertig) => leinwand.toBlob(fertig, typ, 0.9))
  // Safari kann (noch) kein WebP schreiben und liefert dann PNG – beides ist erlaubt.
  const webp = await als('image/webp')
  return webp && webp.type === 'image/webp' ? webp : (await als('image/png'))!
}

/** Kantenlänge des App-Symbols; Android und iOS skalieren es selbst herunter. */
export const SYMBOL_SEITE = 512

/**
 * Das App-Symbol fürs Installieren auf dem Handy: das Logo mittig auf Papier, quadratisch.
 * Das Logo füllt nur 56 % der Fläche – so bleibt es auch in den runden und abgerundeten
 * Masken von Android ganz sichtbar (sichtbare Zone: Kreis mit 80 % Durchmesser).
 */
export async function symbolAus(logo: Blob): Promise<Blob> {
  const bild = await createImageBitmap(logo).catch(() => null)
  if (!bild) throw new Error('unlesbar')
  const leinwand = document.createElement('canvas')
  leinwand.width = leinwand.height = SYMBOL_SEITE
  const g = leinwand.getContext('2d')!
  g.fillStyle = PAPIER
  g.fillRect(0, 0, SYMBOL_SEITE, SYMBOL_SEITE)
  const platz = SYMBOL_SEITE * 0.56
  const faktor = platz / Math.max(bild.width, bild.height)
  const b = bild.width * faktor
  const h = bild.height * faktor
  g.drawImage(bild, (SYMBOL_SEITE - b) / 2, (SYMBOL_SEITE - h) / 2, b, h)
  const png = await new Promise<Blob | null>((fertig) => leinwand.toBlob(fertig, 'image/png'))
  if (!png) throw new Error('unlesbar')
  return png
}

// Nicht „immutable“: Die Plätze a und b werden wiederverwendet. Eine Stunde genügt, weil ein neues Logo
// immer auf dem anderen Platz landet, also unter einer neuen Adresse.
const hoch = (pfad: string, blob: Blob) =>
  uploadBytes(ref(firebaseStorage(), pfad), blob, { contentType: blob.type, cacheControl: 'public, max-age=3600' })
const loesche = (pfade: (string | null)[]) =>
  Promise.all(pfade.filter((p): p is string => !!p).map((p) => deleteObject(ref(firebaseStorage(), p)).catch(() => {})))

/** Lädt ein neues Logo samt App-Symbol hoch, trägt beides ein und löscht die alten. */
export async function ladeLogoHoch(baeckereiId: string, datei: File, alt: Auftritt): Promise<Auftritt> {
  const klein = await verkleinere(datei)
  const symbol = await symbolAus(klein)
  if (klein.size > MAX_GROESSE || symbol.size > MAX_GROESSE) throw new Error('zu-gross')
  // storage.rules erlaubt nur die Plätze a und b; das neue Logo kommt auf den, den das alte nicht belegt.
  // So bleibt die alte Datei stehen, bis das Dokument auf die neue zeigt, und die Adresse ändert sich
  // (der Browser holt also nichts Veraltetes aus dem Cache).
  const platz = alt.logo?.includes('/logo-a') ? 'b' : 'a'
  const neu: Auftritt = {
    logo: `logos/${baeckereiId}/logo-${platz}.${klein.type === 'image/webp' ? 'webp' : 'png'}`,
    symbol: `logos/${baeckereiId}/logo-${platz}-symbol.png`,
    farbe: alt.farbe,
  }
  await Promise.all([hoch(neu.logo!, klein), hoch(neu.symbol!, symbol)])
  await updateDoc(doc(firestore(), 'baeckereien', baeckereiId), { auftritt: neu })
  await loesche([alt.logo, alt.symbol].filter((p) => p !== neu.logo && p !== neu.symbol))
  return neu
}

export async function entferneLogo(baeckereiId: string, alt: Auftritt): Promise<Auftritt> {
  const neu: Auftritt = { logo: null, symbol: null, farbe: alt.farbe }
  await updateDoc(doc(firestore(), 'baeckereien', baeckereiId), { auftritt: neu })
  await loesche([alt.logo, alt.symbol])
  return neu
}

export async function speichereFarbe(baeckereiId: string, farbe: string | null, alt: Auftritt): Promise<Auftritt> {
  const neu: Auftritt = { ...alt, farbe }
  await updateDoc(doc(firestore(), 'baeckereien', baeckereiId), { auftritt: neu })
  return neu
}

/** Vorschau in der Verwaltung, direkt aus Storage. */
export const logoVorschau = (pfad: string) => getDownloadURL(ref(firebaseStorage(), pfad))
