import type { BestellStatus } from '../shared/bestellung'

// Unterwegs gibt es Funklöcher. Was die Fahrerin antippt, merkt sich deshalb zuerst das Gerät und geht dann an
// Firestore; klappt das nicht, später noch einmal. Firestore Lite (config/firestore.ts) kann das nicht selbst.
// Gespeichert werden nur Bestell-IDs und Status, keine Namen oder Adressen.

export type ZustellStatus = Exclude<BestellStatus, 'storniert'>
export type Puffer = Record<string, ZustellStatus>

const schluessel = (baeckereiId: string) => `semmelpost:zustellung:${baeckereiId}`
/** Ohne localStorage (privates Fenster) gilt der Puffer bis zum Neuladen. */
const imSpeicher = new Map<string, Puffer>()

export function lesePuffer(baeckereiId: string): Puffer {
  try {
    const roh: unknown = JSON.parse(window.localStorage.getItem(schluessel(baeckereiId)) ?? 'null')
    if (typeof roh === 'object' && roh !== null) {
      return Object.fromEntries(Object.entries(roh).filter(([, s]) => s === 'neu' || s === 'gepackt' || s === 'geliefert'))
    }
  } catch { /* unten aus dem Speicher */ }
  return imSpeicher.get(baeckereiId) ?? {}
}

function schreibePuffer(baeckereiId: string, p: Puffer): void {
  const leer = Object.keys(p).length === 0
  if (leer) imSpeicher.delete(baeckereiId)
  else imSpeicher.set(baeckereiId, p)
  try {
    if (leer) window.localStorage.removeItem(schluessel(baeckereiId))
    else window.localStorage.setItem(schluessel(baeckereiId), JSON.stringify(p))
  } catch { /* bleibt im Speicher */ }
}

export function merkeZustellung(baeckereiId: string, id: string, status: ZustellStatus): void {
  schreibePuffer(baeckereiId, { ...lesePuffer(baeckereiId), [id]: status })
}

/** Legt die noch nicht gesendeten Status über die Liste vom Server. Storniert bleibt storniert. */
export const mitPuffer = <T extends { id: string; status: BestellStatus }>(liste: T[], p: Puffer): T[] =>
  liste.map((x) => (p[x.id] && x.status !== 'storniert' ? { ...x, status: p[x.id] } : x))

/**
 * Endgültige Absagen von Firestore: Die Bestellung ist inzwischen storniert, gelöscht oder nicht erlaubt.
 * Alles andere gilt als Netzproblem – ohne Verbindung meldet Firestore Lite nämlich nur „unknown“.
 */
const ENDGUELTIG = ['permission-denied', 'not-found', 'invalid-argument', 'failed-precondition']

/**
 * Sendet alles Gemerkte der Reihe nach und hört beim ersten Netzfehler auf.
 * @returns wie viele noch warten, und welche der Server endgültig abgelehnt hat
 */
export async function sendePuffer(baeckereiId: string, setze: (id: string, status: ZustellStatus) => Promise<void>): Promise<{ offen: number; abgelehnt: string[] }> {
  const abgelehnt: string[] = []
  for (let naechste = Object.entries(lesePuffer(baeckereiId))[0]; naechste; naechste = Object.entries(lesePuffer(baeckereiId))[0]) {
    const [id, status] = naechste
    try {
      await setze(id, status)
    } catch (f) {
      if (!ENDGUELTIG.includes(String((f as { code?: unknown } | null)?.code))) break
      abgelehnt.push(id)
    }
    // Nur streichen, was gesendet wurde: Währenddessen kann „Rückgängig“ einen neuen Status gemerkt haben.
    const jetzt = lesePuffer(baeckereiId)
    if (jetzt[id] === status) {
      const { [id]: _weg, ...rest } = jetzt
      schreibePuffer(baeckereiId, rest)
    }
  }
  return { offen: Object.keys(lesePuffer(baeckereiId)).length, abgelehnt }
}
