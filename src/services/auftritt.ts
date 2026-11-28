import { doc, firestore, updateDoc } from '../config/firestore'
import { deleteObject, firebaseStorage, getDownloadURL, ref, uploadBytes } from '../config/storage'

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

/** Lädt ein neues Logo hoch, trägt es ein und löscht das alte. Gibt den neuen Pfad zurück. */
export async function ladeLogoHoch(baeckereiId: string, datei: File, alt: { logo: string | null; farbe: string | null }): Promise<string> {
  if (!ERLAUBT.includes(datei.type)) throw new Error('typ')
  if (datei.size > 10 * MAX_GROESSE) throw new Error('zu-gross')
  const klein = await verkleinere(datei)
  if (klein.size > MAX_GROESSE) throw new Error('zu-gross')
  const endung = klein.type === 'image/webp' ? 'webp' : 'png'
  const pfad = `logos/${baeckereiId}/${zufall()}.${endung}`
  await uploadBytes(ref(firebaseStorage(), pfad), klein, { contentType: klein.type, cacheControl: 'public, max-age=31536000, immutable' })
  await updateDoc(doc(firestore(), 'baeckereien', baeckereiId), { auftritt: { logo: pfad, farbe: alt.farbe } })
  if (alt.logo) await deleteObject(ref(firebaseStorage(), alt.logo)).catch(() => {})
  return pfad
}

export async function entferneLogo(baeckereiId: string, alt: { logo: string | null; farbe: string | null }): Promise<void> {
  await updateDoc(doc(firestore(), 'baeckereien', baeckereiId), { auftritt: { logo: null, farbe: alt.farbe } })
  if (alt.logo) await deleteObject(ref(firebaseStorage(), alt.logo)).catch(() => {})
}

export async function speichereFarbe(baeckereiId: string, farbe: string | null, logo: string | null): Promise<void> {
  await updateDoc(doc(firestore(), 'baeckereien', baeckereiId), { auftritt: { logo, farbe } })
}

/** Vorschau in der Verwaltung, direkt aus Storage. */
export const logoVorschau = (pfad: string) => getDownloadURL(ref(firebaseStorage(), pfad))
