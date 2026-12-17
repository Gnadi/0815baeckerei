import { randomUUID } from 'node:crypto'
import type { Firestore } from 'firebase-admin/firestore'
import { mitgliedschaftAus } from '../../src/shared/rechte'
import { BAECKEREIEN, istBaeckereiId } from './anlegen'
import type { Anrufer } from './team'

// Fotos und Logo für die Social-Media-Beiträge, auf dem Server. Alles mit den Fotos des Teams läuft hier durch:
// auflisten, lesen, hochladen, löschen – der Browser greift auf `fotos/` in Storage gar nicht zu (storage.rules).
// - Lesen: Ein Canvas darf ein Bild aus Storage nur verwenden, wenn der Bucket CORS erlaubt; diese Einstellung
//   wollen wir nicht. Als Daten aus einer Callable Function ist das Bild für das Canvas ein eigenes.
// - Hochladen und Löschen: Direkt aus dem Browser hing das an vielem, was nur in Produktion zählt (Bucket-Name in
//   der Vercel-Umgebung, deployte Storage-Regeln, deren Zugriff auf Firestore, App Check) – und jede Panne kam als
//   dasselbe „unauthorized“ an. Hier prüft eine Stelle Mitgliedschaft, Format, Größe und Platz und sagt, was fehlt.
// Nur Mitglieder der Bäckerei, nie die einer anderen (tests/emulator/trennung.test.ts). Storage bekommt das Modul als
// `Ablage`, damit tests/emulator es ohne firebase-admin/storage prüfen kann.

export const FOTO_PLAETZE = 24
/** Der Browser verkleinert auf 1800 px; so ein JPEG ist weit darunter. Wie MAX_GROESSE in src/services/fotos.ts. */
export const FOTO_HOECHSTENS = 2 * 1024 * 1024

export interface AblageEintrag { pfad: string; id: string; angelegt: number }

export interface Ablage {
  /** null, wenn es die Datei nicht gibt. */
  lade(pfad: string): Promise<{ daten: Buffer; typ: string } | null>
  liste(ordner: string): Promise<AblageEintrag[]>
  /** Legt die Datei nur an, wenn es sie noch nicht gibt; false, wenn der Platz inzwischen belegt ist. */
  speichere(pfad: string, daten: Buffer, id: string): Promise<boolean>
  /** Eine Datei, die es nicht (mehr) gibt, ist kein Fehler. */
  loesche(pfad: string): Promise<void>
}

export type BildFehler = 'ungueltig' | 'kein-mitglied' | 'nicht-gefunden' | 'kein-jpeg' | 'zu-gross' | 'voll'
export type BildErgebnis<T> = ({ ok: true } & T) | { ok: false; grund: BildFehler }

/** Die festen Plätze aus storage.rules (0–23) – nichts anderes liegt dort. */
const FOTO = /^fotos\/([A-Za-z0-9_-]{1,128})\/([0-9]|1[0-9]|2[0-3])[.]jpg$/
const LOGO = /^logos\/([A-Za-z0-9_-]{1,128})\/[A-Za-z0-9_-]{1,40}[.](webp|png|jpg)$/

/** Wie überall: Mitglied ist, wer im Dokument der Bäckerei mit einer Rolle unter `mitglieder` steht. */
async function istMitglied(db: Firestore, baeckereiId: string, uid: string): Promise<boolean> {
  return mitgliedschaftAus((await db.collection(BAECKEREIEN).doc(baeckereiId).get()).data(), uid) !== null
}

/** Die Fotos einer Bäckerei, die neuesten zuerst – ohne Inhalt, den lädt `ladeBild` einzeln. */
export async function listeFotos(db: Firestore, ablage: Ablage, anrufer: Anrufer, roh: unknown): Promise<BildErgebnis<{ fotos: AblageEintrag[] }>> {
  const baeckereiId = (roh as { baeckereiId?: unknown } | null)?.baeckereiId
  if (!istBaeckereiId(baeckereiId)) return { ok: false, grund: 'ungueltig' }
  if (!(await istMitglied(db, baeckereiId, anrufer.uid))) return { ok: false, grund: 'kein-mitglied' }
  const fotos = (await ablage.liste(`fotos/${baeckereiId}`))
    .filter((f) => FOTO.exec(f.pfad)?.[1] === baeckereiId)
    .sort((x, y) => y.angelegt - x.angelegt)
  return { ok: true, fotos }
}

/** Ein Foto oder das Logo der eigenen Bäckerei, als Base64. Andere Pfade gibt es nicht – auch nicht mit „..“. */
export async function ladeBild(db: Firestore, ablage: Ablage, anrufer: Anrufer, roh: unknown): Promise<BildErgebnis<{ daten: string; typ: string }>> {
  const pfad = (roh as { pfad?: unknown } | null)?.pfad
  if (typeof pfad !== 'string') return { ok: false, grund: 'ungueltig' }
  const baeckereiId = (FOTO.exec(pfad) ?? LOGO.exec(pfad))?.[1]
  if (!baeckereiId) return { ok: false, grund: 'ungueltig' }
  if (!(await istMitglied(db, baeckereiId, anrufer.uid))) return { ok: false, grund: 'kein-mitglied' }
  const datei = await ablage.lade(pfad)
  if (!datei) return { ok: false, grund: 'nicht-gefunden' }
  return { ok: true, daten: datei.daten.toString('base64'), typ: datei.typ }
}

/** Ein JPEG beginnt mit FF D8 FF. Mehr braucht es nicht: Gezeigt wird es nur dem Team, und zwar als Bild. */
const istJpeg = (d: Buffer) => d.length > 3 && d[0] === 0xff && d[1] === 0xd8 && d[2] === 0xff

/**
 * Ein Foto für die Bäckerei: auf den ersten freien Platz (0–23). Belegt jemand denselben Platz gleichzeitig,
 * schlägt das Anlegen fehl (Ablage.speichere legt nur Neues an), und es geht mit dem nächsten weiter.
 */
export async function speichereFoto(
  db: Firestore, ablage: Ablage, anrufer: Anrufer, roh: unknown, jetzt = Date.now(),
): Promise<BildErgebnis<{ foto: AblageEintrag }>> {
  const d = (typeof roh === 'object' && roh !== null ? roh : {}) as { baeckereiId?: unknown; daten?: unknown }
  if (!istBaeckereiId(d.baeckereiId) || typeof d.daten !== 'string') return { ok: false, grund: 'ungueltig' }
  // Base64 ist ein Drittel größer; schon die Länge sagt, ob es zu groß ist, bevor irgendetwas dekodiert wird.
  if (d.daten.length > Math.ceil(FOTO_HOECHSTENS / 3) * 4) return { ok: false, grund: 'zu-gross' }
  if (!(await istMitglied(db, d.baeckereiId, anrufer.uid))) return { ok: false, grund: 'kein-mitglied' }
  const daten = Buffer.from(d.daten, 'base64')
  if (daten.length >= FOTO_HOECHSTENS) return { ok: false, grund: 'zu-gross' }
  if (!istJpeg(daten)) return { ok: false, grund: 'kein-jpeg' }

  const belegt = new Set((await ablage.liste(`fotos/${d.baeckereiId}`)).map((f) => f.pfad))
  const id = randomUUID()
  for (let platz = 0; platz < FOTO_PLAETZE; platz++) {
    const pfad = `fotos/${d.baeckereiId}/${platz}.jpg`
    if (belegt.has(pfad)) continue
    if (await ablage.speichere(pfad, daten, id)) return { ok: true, foto: { pfad, id, angelegt: jetzt } }
  }
  return { ok: false, grund: 'voll' }
}

/** Ein Foto der eigenen Bäckerei löschen. Wie beim Hochladen: jedes Mitglied, wie es auch Werbung machen darf. */
export async function loescheFoto(db: Firestore, ablage: Ablage, anrufer: Anrufer, roh: unknown): Promise<BildErgebnis<object>> {
  const pfad = (roh as { pfad?: unknown } | null)?.pfad
  const baeckereiId = typeof pfad === 'string' ? FOTO.exec(pfad)?.[1] : undefined
  if (typeof pfad !== 'string' || !baeckereiId) return { ok: false, grund: 'ungueltig' }
  if (!(await istMitglied(db, baeckereiId, anrufer.uid))) return { ok: false, grund: 'kein-mitglied' }
  await ablage.loesche(pfad)
  return { ok: true }
}
