import { deleteObject, firebaseStorage, getBlob, getMetadata, listAll, ref, uploadBytes } from '../config/storage'

// Eigene Fotos für die Social-Media-Beiträge, gemeinsam fürs ganze Team in Storage (`fotos/<bäckerei>/<platz>.jpg`).
// Nicht öffentlich: geladen wird mit getBlob über die Anmeldung, nicht über eine Download-URL mit Token, die jede:r
// mit dem Link öffnen könnte. Die Plätze 0–23 begrenzen die Menge schon in storage.rules.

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

const ordner = (baeckereiId: string) => ref(firebaseStorage(), `fotos/${baeckereiId}`)
const platzVon = (name: string) => Number(name.replace(/[.]jpg$/, ''))

/** Alle Fotos der Bäckerei, die neuesten zuerst. Ein Foto, das sich nicht laden lässt, fehlt einfach. */
export async function ladeTeamFotos(baeckereiId: string): Promise<TeamFoto[]> {
  const { items } = await listAll(ordner(baeckereiId))
  const fotos = await Promise.all(items.map(async (eintrag) => {
    try {
      const [meta, daten] = await Promise.all([getMetadata(eintrag), getBlob(eintrag)])
      return { id: meta.customMetadata?.id ?? `${eintrag.fullPath}-${meta.generation}`, pfad: eintrag.fullPath, daten, angelegt: Date.parse(meta.timeCreated) }
    } catch (f) {
      console.warn('Foto nicht geladen', eintrag.fullPath, f)
      return null
    }
  }))
  return fotos.filter((f): f is TeamFoto => f !== null).sort((x, y) => y.angelegt - x.angelegt)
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
