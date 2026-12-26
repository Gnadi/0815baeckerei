import { collection, firestore, getDocs, query, where } from '../config/firestore'
import { firebaseFunctions, httpsCallable } from '../config/functions'
import type { AboAktion, AboAnsicht, AboStatus } from '../shared/abo'
import type { Wochentag } from '../shared/typen'

// Abos: die Kundschaft verwaltet ihres über Functions mit dem Schlüssel aus der E-Mail,
// die Bäckerei liest ihre Abos direkt (zum Planen).

export async function aboAnsehen(id: string, schluessel: string): Promise<AboAnsicht> {
  const aufruf = httpsCallable<{ id: string; schluessel: string }, AboAnsicht>(firebaseFunctions(), 'aboAnsehen')
  return (await aufruf({ id, schluessel })).data
}

export async function aboAendern(id: string, schluessel: string, aktion: AboAktion): Promise<void> {
  const aufruf = httpsCallable<{ id: string; schluessel: string; aktion: AboAktion }, { ok: true }>(firebaseFunctions(), 'aboAendern')
  await aufruf({ id, schluessel, aktion })
}

/** Pausieren, fortsetzen oder kündigen durch die angemeldete Bäckerei. */
export async function aboVerwalten(id: string, aktion: AboAktion): Promise<void> {
  const aufruf = httpsCallable<{ id: string; aktion: AboAktion }, { ok: true }>(firebaseFunctions(), 'aboVerwalten')
  await aufruf({ id, aktion })
}

export interface VerwaltetesAbo {
  id: string
  wochentag: Wochentag
  status: AboStatus
  pausiertBis: string | null
  positionen: { id: string; name: string; menge: number }[]
  zeit: string
  name: string
  telefon: string
  /** Ohne E-Mail hat die Kundschaft keinen Link: Pausieren und Kündigen geht dann nur über die Bäckerei. */
  email: string
  adresse: { strasse: string; hausnummer: string; stock: string; plz: string }
  eingetragen: boolean
  /** Der zuletzt erledigte Liefertag (angelegt, ausgefallen, geschlossen oder pausiert), Tagesschlüssel oder ''. */
  letzterTag: string
  /** Der letzte Tag, an dem das Abo ausgefallen ist (ausverkauft, Tag voll), oder ''. */
  letzterAusfall: string
}

const text = (v: unknown) => (typeof v === 'string' ? v : '')
const objekt = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {})

export function pruefeAbo(id: string, roh: unknown): VerwaltetesAbo {
  const d = objekt(roh)
  const a = objekt(d.adresse)
  const w = Number(d.wochentag)
  return {
    id,
    wochentag: (Number.isInteger(w) && w >= 0 && w <= 6 ? w : 0) as Wochentag,
    status: d.status === 'pausiert' || d.status === 'gekuendigt' || d.status === 'unbestaetigt' ? d.status : 'aktiv',
    pausiertBis: typeof d.pausiertBis === 'string' ? d.pausiertBis : null,
    positionen: (Array.isArray(d.positionen) ? d.positionen : []).map((p) => {
      const o = objekt(p)
      return { id: text(o.id), name: text(o.name), menge: typeof o.menge === 'number' ? o.menge : 0 }
    }),
    zeit: text(d.zeit),
    name: text(objekt(d.kunde).name),
    telefon: text(objekt(d.kunde).telefon),
    email: text(objekt(d.kunde).email),
    adresse: { strasse: text(a.strasse), hausnummer: text(a.hausnummer), stock: text(a.stock), plz: text(a.plz) },
    eingetragen: typeof d.eingetragenVon === 'string' && d.eingetragenVon !== '',
    letzterTag: text(d.letzterTag),
    letzterAusfall: text(d.letzterAusfall),
  }
}

/**
 * Laufende und pausierte Abos einer Bäckerei; gekündigte interessieren beim Planen nicht, unbestätigte
 * (Double-Opt-In) liefern noch nichts aus.
 */
export async function ladeAbos(baeckereiId: string): Promise<VerwaltetesAbo[]> {
  // In der Abfrage gefiltert, nicht erst hier: Gekündigte bleiben drei Monate liegen und kosteten sonst bei
  // jedem Aufruf der Übersicht einen Lesezugriff.
  const q = query(collection(firestore(), 'abos'), where('baeckereiId', '==', baeckereiId), where('status', 'in', ['aktiv', 'pausiert']))
  return (await getDocs(q)).docs.map((d) => pruefeAbo(d.id, d.data())).filter((a) => a.status === 'aktiv' || a.status === 'pausiert')
}
