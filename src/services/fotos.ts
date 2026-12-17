import { firebaseFunctions, httpsCallable } from '../config/functions'
import { deleteObject, firebaseStorage, ref, uploadBytes } from '../config/storage'

// Eigene Fotos für die Social-Media-Beiträge, gemeinsam fürs ganze Team in Storage (`fotos/<bäckerei>/<platz>.jpg`).
// Hochladen und Löschen gehen direkt an Storage (storage.rules). Gelesen wird über die Functions `fotosAuflisten`
// und `bildLaden` (functions/src/fotos.ts): Ein Canvas dürfte Bilder direkt aus Storage nur mit einer CORS-Freigabe
// am Bucket verwenden, und die wollen wir nicht. Die Plätze 0–23 begrenzen die Menge schon in storage.rules.

export const HOECHSTENS = 24
/** Lange Seite in Pixel: reicht für 1080 × 1920 auch bei Zuschnitt, und das Foto bleibt unter 2 MB. */
const LANGE_SEITE = 1800
const MAX_GROESSE = 2 * 1024 * 1024

export interface TeamFoto {
  /** Bleibt gleich, solange das Foto lebt; ein später neu belegter Platz bekommt eine andere. */
  id: string
  pfad: string
  daten: Blob
  angelegt: number
}

const platzVon = (name: string) => Number(name.replace(/[.]jpg$/, ''))

interface Eintrag { pfad: string; id: string; angelegt: number }
const aufruf = <E, A>(name: string) => (eingabe: E) => httpsCallable<E, A>(firebaseFunctions(), name)(eingabe).then((r) => r.data)
const auflisten = aufruf<{ baeckereiId: string }, { fotos: Eintrag[] }>('fotosAuflisten')
const bildLaden = aufruf<{ pfad: string }, { daten: string; typ: string }>('bildLaden')

/** Ein Bild aus Storage (Foto oder Logo der eigenen Bäckerei) als Blob, über die Function. */
export async function ladeBild(pfad: string): Promise<Blob> {
  const { daten, typ } = await bildLaden({ pfad })
  return new Blob([Uint8Array.from(atob(daten), (z) => z.charCodeAt(0))], { type: typ })
}

/** Alle Fotos der Bäckerei, die neuesten zuerst. Ein Foto, das sich nicht laden lässt, fehlt einfach. */
export async function ladeTeamFotos(baeckereiId: string): Promise<TeamFoto[]> {
  const { fotos } = await auflisten({ baeckereiId })
  const geladen = await Promise.all(fotos.map(async (f) => {
    try {
      return { ...f, daten: await ladeBild(f.pfad) }
    } catch (fehler) {
      console.warn('Foto nicht geladen', f.pfad, fehler)
      return null
    }
  }))
  return geladen.filter((f): f is TeamFoto => f !== null)
}

/**
 * Verkleinert das Foto und legt es auf den ersten freien Platz. Ist der inzwischen von jemand anderem
 * belegt, lehnen die Regeln ab, und es geht mit dem nächsten weiter.
 */
export async function speichereTeamFoto(baeckereiId: string, datei: File, belegt: string[]): Promise<TeamFoto> {
  const daten = await verkleinert(datei)
  if (daten.size >= MAX_GROESSE) throw new Error('zu-gross')
  const besetzt = new Set(belegt.map((p) => platzVon(p.split('/').pop() ?? '')))
  const id = crypto.randomUUID()
  for (let platz = 0; platz < HOECHSTENS; platz++) {
    if (besetzt.has(platz)) continue
    const pfad = `fotos/${baeckereiId}/${platz}.jpg`
    try {
      await uploadBytes(ref(firebaseStorage(), pfad), daten, { contentType: 'image/jpeg', customMetadata: { id } })
      return { id, pfad, daten, angelegt: Date.now() }
    } catch (f) {
      if ((f as { code?: string }).code !== 'storage/unauthorized') throw f
    }
  }
  throw new Error('voll')
}

export async function loescheTeamFoto(pfad: string): Promise<void> {
  await deleteObject(ref(firebaseStorage(), pfad))
}

async function verkleinert(datei: File): Promise<Blob> {
  // createImageBitmap beachtet die EXIF-Drehung von Handyfotos; GPS und andere Metadaten fallen beim Neuzeichnen weg.
  const bild = await createImageBitmap(datei, { imageOrientation: 'from-image' }).catch(() => null)
  if (!bild) throw new Error('unlesbar')
  const k = Math.min(1, LANGE_SEITE / Math.max(bild.width, bild.height))
  const leinwand = document.createElement('canvas')
  leinwand.width = Math.max(1, Math.round(bild.width * k))
  leinwand.height = Math.max(1, Math.round(bild.height * k))
  leinwand.getContext('2d')?.drawImage(bild, 0, 0, leinwand.width, leinwand.height)
  bild.close()
  return new Promise((fertig, fehler) => leinwand.toBlob((b) => (b ? fertig(b) : fehler(new Error('unlesbar'))), 'image/jpeg', 0.86))
}
