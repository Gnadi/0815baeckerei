import { firebaseAuth } from '../config/auth'
import { firebaseFunctions, httpsCallable, rufeMitFortschritt } from '../config/functions'
import { groesse, leseBild, type Gelesen } from '../lib/bildLesen'

// Eigene Fotos für die Social-Media-Beiträge, gemeinsam fürs ganze Team in Storage (`fotos/<bäckerei>/<platz>.jpg`).
// Alles geht über Functions (functions/src/fotos.ts): auflisten, lesen, hochladen, löschen. Der Browser greift auf
// Storage nicht selbst zu – direkt hochgeladen hing es an Bucket-Name, Storage-Regeln und App Check in Produktion,
// und jede Panne sah gleich aus. Die Function prüft Mitgliedschaft, Format, Größe und wählt den freien Platz.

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

interface Eintrag { pfad: string; id: string; angelegt: number }
const aufruf = <E, A>(name: string) => (eingabe: E) => httpsCallable<E, A>(firebaseFunctions(), name)(eingabe).then((r) => r.data)
const auflisten = aufruf<{ baeckereiId: string }, { fotos: Eintrag[] }>('fotosAuflisten')
const bildLaden = aufruf<{ pfad: string }, { daten: string; typ: string }>('bildLaden')

/** Ein Bild aus Storage (Foto oder Logo der eigenen Bäckerei) als Blob, über die Function. */
export async function ladeBild(pfad: string): Promise<Blob> {
  const { daten, typ } = await bildLaden({ pfad })
  return new Blob([Uint8Array.from(atob(daten), (z) => z.charCodeAt(0))], { type: typ })
}

/**
 * Schon geladene Fotos dieser Sitzung, nach Pfad und Kennung (ein Platz kann später ein anderes Foto tragen).
 * Jedes Foto kommt sonst bei jedem Öffnen von „Social Media“ wieder als Base64 durch eine Function.
 */
const geladeneFotos = new Map<string, Promise<Blob>>()
/** Höchstens so viele Fotos gleichzeitig: 24 auf einmal brachten die Function an die Grenze ihres Speichers. */
const GLEICHZEITIG = 4

/** Alle Fotos der Bäckerei, die neuesten zuerst. Ein Foto, das sich nicht laden lässt, fehlt einfach. */
export async function ladeTeamFotos(baeckereiId: string): Promise<TeamFoto[]> {
  const { fotos } = await auflisten({ baeckereiId })
  const geladen: (TeamFoto | null)[] = new Array(fotos.length).fill(null)
  let naechstes = 0
  const arbeite = async () => {
    while (naechstes < fotos.length) {
      const i = naechstes++
      const f = fotos[i]
      const schluessel = `${f.pfad}#${f.id}`
      try {
        if (!geladeneFotos.has(schluessel)) geladeneFotos.set(schluessel, ladeBild(f.pfad))
        geladen[i] = { ...f, daten: await geladeneFotos.get(schluessel)! }
      } catch (fehler) {
        geladeneFotos.delete(schluessel)
        console.warn('Foto nicht geladen', f.pfad, fehler)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(GLEICHZEITIG, fotos.length) }, arbeite))
  return geladen.filter((f): f is TeamFoto => f !== null)
}

/**
 * Wie weit ein Foto ist: erst wird es gelesen und verkleinert (ohne Anteil – bei HEIC kann das ein paar Sekunden
 * dauern), dann hochgeladen (Anteil 0 bis 1).
 */
export type Fortschritt = { schritt: 'vorbereiten' } | { schritt: 'hochladen'; anteil: number }

/** Verkleinert das Foto und lädt es hoch; den Platz wählt die Function. Wirft mit dem Grund als `message`. */
export async function speichereTeamFoto(baeckereiId: string, datei: File, melde: (f: Fortschritt) => void = () => {}): Promise<TeamFoto> {
  melde({ schritt: 'vorbereiten' })
  const daten = await verkleinert(datei)
  if (daten.size >= MAX_GROESSE) throw new Error('zu-gross')
  melde({ schritt: 'hochladen', anteil: 0 })
  const token = await firebaseAuth().currentUser?.getIdToken()
  const { foto } = await rufeMitFortschritt<{ baeckereiId: string; daten: string }, { foto: Eintrag }>(
    'fotoHochladen', { baeckereiId, daten: await alsBase64(daten) }, token, (anteil) => melde({ schritt: 'hochladen', anteil }),
  )
  return { ...foto, daten }
}

export async function loescheTeamFoto(pfad: string): Promise<void> {
  await aufruf<{ pfad: string }, unknown>('fotoLoeschen')({ pfad })
}

function alsBase64(daten: Blob): Promise<string> {
  return new Promise((fertig, fehler) => {
    const leser = new FileReader()
    leser.onload = () => fertig(String(leser.result).replace(/^data:[^,]*,/, ''))
    leser.onerror = () => fehler(leser.error)
    leser.readAsDataURL(daten)
  })
}

/** Ein JPEG beginnt mit FF D8 FF. */
async function istJpeg(datei: Blob): Promise<boolean> {
  const kopf = new Uint8Array(await datei.slice(0, 3).arrayBuffer())
  return kopf[0] === 0xff && kopf[1] === 0xd8 && kopf[2] === 0xff
}

async function verkleinert(datei: File): Promise<Blob> {
  // Jedes Format, auch HEIC vom iPhone (lib/bildLesen.ts), richtig gedreht. GPS und andere Metadaten fallen beim
  // Neuzeichnen weg.
  try {
    return await neuGezeichnet(await leseBild(datei))
  } catch (fehler) {
    // Wie in 0815 Memories: Lässt sich ein Foto hier nicht verarbeiten (zu wenig Speicher auf dem Handy, ein Browser
    // ohne die nötigen Funktionen), geht ein JPEG, das klein genug ist, eben so hoch, wie es ist. Die Function prüft
    // es ohnehin noch einmal.
    if (datei.size < MAX_GROESSE && (await istJpeg(datei))) return datei
    throw fehler
  }
}

async function neuGezeichnet(bild: Gelesen): Promise<Blob> {
  const { breite, hoehe } = groesse(bild)
  const k = Math.min(1, LANGE_SEITE / Math.max(breite, hoehe))
  const leinwand = document.createElement('canvas')
  leinwand.width = Math.max(1, Math.round(breite * k))
  leinwand.height = Math.max(1, Math.round(hoehe * k))
  const g = leinwand.getContext('2d')
  if (!g) throw new Error('unlesbar')
  g.imageSmoothingQuality = 'high'
  g.drawImage(bild, 0, 0, leinwand.width, leinwand.height)
  if ('close' in bild) bild.close()
  return new Promise((fertig, fehler) => leinwand.toBlob((b) => (b ? fertig(b) : fehler(new Error('unlesbar'))), 'image/jpeg', 0.86))
}
