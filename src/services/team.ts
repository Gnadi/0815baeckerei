import { collection, firestore, getDocs, query, where } from '../config/firestore'
import { firebaseFunctions, httpsCallable } from '../config/functions'
import { bereinigeRechte, type Recht, type Rolle } from '../shared/rechte'

// Das Team einer Bäckerei. Lesen direkt (Regeln: Mitglieder bzw. Inhaber:innen), alles
// Ändernde über Functions (functions/src/team.ts).

export interface Teammitglied {
  uid: string
  email: string
  rolle: Rolle
  rechte: Recht[]
}

export interface OffeneEinladung {
  id: string
  email: string
  rolle: Rolle
  rechte: Recht[]
  ablauf: Date
}

const text = (v: unknown) => (typeof v === 'string' ? v : '')
const rolle = (v: unknown): Rolle => (v === 'inhaber' ? 'inhaber' : 'mitarbeit')
const datum = (v: unknown) => (v && typeof (v as { toDate?: () => Date }).toDate === 'function' ? (v as { toDate: () => Date }).toDate() : new Date(0))

export async function ladeTeam(baeckereiId: string): Promise<Teammitglied[]> {
  const liste = await getDocs(collection(firestore(), 'baeckereien', baeckereiId, 'team'))
  return liste.docs
    .map((d) => ({ uid: d.id, email: text(d.data().email), rolle: rolle(d.data().rolle), rechte: bereinigeRechte(d.data().rechte) }))
    .sort((a, b) => (a.rolle === b.rolle ? a.email.localeCompare(b.email) : a.rolle === 'inhaber' ? -1 : 1))
}

/** Offene, noch gültige Einladungen (nur Inhaber:innen dürfen sie lesen). */
export async function ladeEinladungen(baeckereiId: string): Promise<OffeneEinladung[]> {
  const q = query(collection(firestore(), 'einladungen'), where('baeckereiId', '==', baeckereiId), where('benutzt', '==', false))
  const jetzt = new Date()
  return (await getDocs(q)).docs
    .map((d) => ({ id: d.id, email: text(d.data().email), rolle: rolle(d.data().rolle), rechte: bereinigeRechte(d.data().rechte), ablauf: datum(d.data().ablauf) }))
    .filter((e) => e.ablauf > jetzt)
}

const aufruf = <E, A>(name: string) => (eingabe: E) => httpsCallable<E, A>(firebaseFunctions(), name)(eingabe).then((r) => r.data)

export const einladen = aufruf<{ baeckereiId: string; email: string; rolle: Rolle; rechte: Recht[] }, { ok: true; id: string }>('einladen')
export const einladungAnsehen = aufruf<{ schluessel: string }, { baeckereiName: string; email: string; rolle: Rolle; rechte: Recht[] }>('einladungAnsehen')
export const einladungAnnehmen = aufruf<{ schluessel: string }, { ok: true; slug: string }>('einladungAnnehmen')
export const mitgliedAendern = aufruf<{ baeckereiId: string; uid: string; rolle: Rolle; rechte: Recht[] }, { ok: true }>('mitgliedAendern')
export const mitgliedEntfernen = aufruf<{ baeckereiId: string; uid: string }, { ok: true }>('mitgliedEntfernen')
export const einladungZurueckziehen = aufruf<{ baeckereiId: string; id: string }, { ok: true }>('einladungZurueckziehen')
/** Löscht die Bäckerei mit allem (functions/src/loeschen.ts); `slug` ist die Bestätigung. */
export const baeckereiLoeschen = aufruf<{ baeckereiId: string; slug: string }, { ok: true }>('baeckereiLoeschen')
/** Löscht das eigene Konto samt Mitgliedschaften. */
export const kontoLoeschen = aufruf<Record<string, never>, { ok: true }>('kontoLoeschen')

/** Auskunft zu einer E-Mail-Adresse in der eigenen Bäckerei (Art. 15 DSGVO), als Rohdaten zum Herunterladen. */
export const kundendatenAnsehen = aufruf<{ baeckereiId: string; email: string }, { ok: true; bestellungen: unknown[]; abos: unknown[]; firmen: unknown[] }>('kundendatenAnsehen')
/** Leert Name, E-Mail, Telefon, Adresse und Hinweis zu einer E-Mail-Adresse (Art. 17 DSGVO). */
export const kundendatenLoeschen = aufruf<{ baeckereiId: string; email: string }, { ok: true; bestellungen: number; abos: number }>('kundendatenLoeschen')
