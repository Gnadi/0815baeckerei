import type { Firestore } from 'firebase-admin/firestore'
import type { Anrufer } from './team'

// Fotos und Logo für die Social-Media-Beiträge, gelesen auf dem Server. Ein Canvas darf ein Bild aus Storage nur
// verwenden, wenn der Bucket CORS erlaubt; diese Einstellung am Bucket wollen wir nicht. Über eine Callable Function
// kommt das Bild als Daten im Browser an und ist für das Canvas ein eigenes Bild. Lesen darf nur, wer Mitglied der
// Bäckerei ist – die Fotos sind nicht öffentlich. Storage bekommt das Modul als `Ablage`, damit tests/emulator es
// ohne firebase-admin/storage prüfen kann.

export const FOTO_PLAETZE = 24

export interface AblageEintrag { pfad: string; id: string; angelegt: number }

export interface Ablage {
  /** null, wenn es die Datei nicht gibt. */
  lade(pfad: string): Promise<{ daten: Buffer; typ: string } | null>
  liste(ordner: string): Promise<AblageEintrag[]>
}

export type BildFehler = 'ungueltig' | 'kein-mitglied' | 'nicht-gefunden'
export type BildErgebnis<T> = ({ ok: true } & T) | { ok: false; grund: BildFehler }

// Firestore-IDs: automatisch vergeben (20 Zeichen) oder beim Anlegen gewählt, etwa „baeckerei-kornblume“.
const ID = /^[A-Za-z0-9_-]{1,64}$/
/** Die festen Plätze aus storage.rules (0–23) – nichts anderes liegt dort. */
const FOTO = /^fotos\/([A-Za-z0-9_-]{1,64})\/([0-9]|1[0-9]|2[0-3])[.]jpg$/
const LOGO = /^logos\/([A-Za-z0-9_-]{1,64})\/[A-Za-z0-9_-]{1,40}[.](webp|png|jpg)$/

async function istMitglied(db: Firestore, baeckereiId: string, uid: string): Promise<boolean> {
  const b = await db.doc(`baeckereien/${baeckereiId}`).get()
  const mitglieder = b.get('mitglieder') as Record<string, unknown> | undefined
  return b.exists && !!mitglieder && Object.prototype.hasOwnProperty.call(mitglieder, uid)
}

/** Die Fotos einer Bäckerei, die neuesten zuerst – ohne Inhalt, den lädt `ladeBild` einzeln. */
export async function listeFotos(db: Firestore, ablage: Ablage, anrufer: Anrufer, roh: unknown): Promise<BildErgebnis<{ fotos: AblageEintrag[] }>> {
  const baeckereiId = (roh as { baeckereiId?: unknown } | null)?.baeckereiId
  if (typeof baeckereiId !== 'string' || !ID.test(baeckereiId)) return { ok: false, grund: 'ungueltig' }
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
