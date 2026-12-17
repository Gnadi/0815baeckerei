// Eigene Fotos für die Social-Media-Beiträge. Sie bleiben auf diesem Gerät (IndexedDB) und werden nirgends
// hochgeladen: keine Rechte, keine Speicherkosten, kein fremdes Foto auf unserem Server. Dafür sind sie nach
// dem Neuladen noch da und lassen sich in jedem Beitrag wieder einsetzen. Gespeichert wird je Bäckerei.

export interface EigenesFoto {
  id: string
  /** Verkleinert und als JPEG – ein Handyfoto hat sonst schnell 10 MB. */
  daten: Blob
  /** Bäckerei (slug), damit sich zwei Bäckereien auf einem Gerät nicht mischen. */
  baeckerei: string
  angelegt: number
}

/** Mehr braucht keine Bäckerei für ihre Beiträge; so bleibt der Speicher im Browser klein. */
export const HOECHSTENS = 24
/** Lange Seite in Pixel: reicht für 1080 × 1920 auch bei Zuschnitt. */
const LANGE_SEITE = 2160

const DB = 'semmelpost-fotos'
const ABLAGE = 'fotos'

function oeffnen(): Promise<IDBDatabase> {
  return new Promise((fertig, fehler) => {
    const anfrage = indexedDB.open(DB, 1)
    anfrage.onupgradeneeded = () => {
      const ablage = anfrage.result.createObjectStore(ABLAGE, { keyPath: 'id' })
      ablage.createIndex('baeckerei', 'baeckerei')
    }
    anfrage.onsuccess = () => fertig(anfrage.result)
    anfrage.onerror = () => fehler(anfrage.error)
  })
}

async function mit<T>(modus: IDBTransactionMode, tun: (ablage: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await oeffnen()
  try {
    return await new Promise<T>((fertig, fehler) => {
      const anfrage = tun(db.transaction(ABLAGE, modus).objectStore(ABLAGE))
      anfrage.onsuccess = () => fertig(anfrage.result)
      anfrage.onerror = () => fehler(anfrage.error)
    })
  } finally {
    db.close()
  }
}

/** Die Fotos einer Bäckerei, die neuesten zuerst. */
export async function ladeFotos(baeckerei: string): Promise<EigenesFoto[]> {
  const alle = await mit<EigenesFoto[]>('readonly', (a) => a.index('baeckerei').getAll(baeckerei) as IDBRequest<EigenesFoto[]>)
  return alle.sort((x, y) => y.angelegt - x.angelegt)
}

export async function loescheFoto(id: string): Promise<void> {
  await mit('readwrite', (a) => a.delete(id))
}

/** Verkleinert das Foto und legt es ab. Gibt das gespeicherte Foto zurück. */
export async function speichereFoto(baeckerei: string, datei: File): Promise<EigenesFoto> {
  const foto: EigenesFoto = { id: crypto.randomUUID(), daten: await verkleinert(datei), baeckerei, angelegt: Date.now() }
  await mit('readwrite', (a) => a.put(foto))
  return foto
}

async function verkleinert(datei: File): Promise<Blob> {
  // createImageBitmap beachtet die EXIF-Drehung von Handyfotos.
  const bild = await createImageBitmap(datei, { imageOrientation: 'from-image' })
  const k = Math.min(1, LANGE_SEITE / Math.max(bild.width, bild.height))
  const leinwand = document.createElement('canvas')
  leinwand.width = Math.round(bild.width * k)
  leinwand.height = Math.round(bild.height * k)
  leinwand.getContext('2d')?.drawImage(bild, 0, 0, leinwand.width, leinwand.height)
  bild.close()
  return new Promise((fertig, fehler) => leinwand.toBlob((b) => (b ? fertig(b) : fehler(new Error('Foto nicht lesbar'))), 'image/jpeg', 0.88))
}
