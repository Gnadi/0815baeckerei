import { doc, firestore, updateDoc } from '../config/firestore'
import { deleteObject, firebaseStorage, getDownloadURL, ref, uploadBytes } from '../config/storage'
import { PAPIER } from '../shared/farbe'
import type { Auftritt } from './pruefeBaeckerei'

// Logo und Farbe einer Bäckerei. Das Bild wird im Browser verkleinert und neu gespeichert,
// bevor es hochgeht: kleiner, schneller geladen – und Metadaten wie GPS aus Handyfotos fallen
// dabei weg. In Firestore steht nur der Pfad; die öffentliche URL baut die Spiegel-Function.

export const MAX_SEITE = 512
export const MAX_GROESSE = 1024 * 1024
export const ERLAUBT = ['image/png', 'image/jpeg', 'image/webp']

export type LogoFehler = 'typ' | 'zu-gross' | 'unlesbar'

/** Verkleinert auf höchstens MAX_SEITE Pixel; WebP, wo der Browser es kann, sonst PNG. */
export async function verkleinere(datei: Blob): Promise<Blob> {
  const bild = await createImageBitmap(datei).catch(() => null)
  if (!bild) throw new Error('unlesbar')
  const faktor = Math.min(1, MAX_SEITE / Math.max(bild.width, bild.height))
  const leinwand = document.createElement('canvas')
  leinwand.width = Math.max(1, Math.round(bild.width * faktor))
  leinwand.height = Math.max(1, Math.round(bild.height * faktor))
  leinwand.getContext('2d')!.drawImage(bild, 0, 0, leinwand.width, leinwand.height)
  const als = (typ: string) => new Promise<Blob | null>((fertig) => leinwand.toBlob(fertig, typ, 0.9))
  // Safari kann (noch) kein WebP schreiben und liefert dann PNG – beides ist erlaubt.
  const webp = await als('image/webp')
  return webp && webp.type === 'image/webp' ? webp : (await als('image/png'))!
}

const zufall = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 20)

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

const hoch = (pfad: string, blob: Blob) =>
  uploadBytes(ref(firebaseStorage(), pfad), blob, { contentType: blob.type, cacheControl: 'public, max-age=31536000, immutable' })
const loesche = (pfade: (string | null)[]) =>
  Promise.all(pfade.filter((p): p is string => !!p).map((p) => deleteObject(ref(firebaseStorage(), p)).catch(() => {})))

/** Lädt ein neues Logo samt App-Symbol hoch, trägt beides ein und löscht die alten. */
export async function ladeLogoHoch(baeckereiId: string, datei: File, alt: Auftritt): Promise<Auftritt> {
  if (!ERLAUBT.includes(datei.type)) throw new Error('typ')
  if (datei.size > 10 * MAX_GROESSE) throw new Error('zu-gross')
  const klein = await verkleinere(datei)
  const symbol = await symbolAus(klein)
  if (klein.size > MAX_GROESSE || symbol.size > MAX_GROESSE) throw new Error('zu-gross')
  const name = zufall()
  const neu: Auftritt = {
    logo: `logos/${baeckereiId}/${name}.${klein.type === 'image/webp' ? 'webp' : 'png'}`,
    symbol: `logos/${baeckereiId}/${name}-symbol.png`,
    farbe: alt.farbe,
  }
  await Promise.all([hoch(neu.logo!, klein), hoch(neu.symbol!, symbol)])
  await updateDoc(doc(firestore(), 'baeckereien', baeckereiId), { auftritt: neu })
  await loesche([alt.logo, alt.symbol])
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
