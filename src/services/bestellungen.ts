import { collection, doc, firestore, getDoc, getDocs, orderBy, query, updateDoc, where } from '../config/firestore'
import { firebaseFunctions, httpsCallable, mitAppCheck } from '../config/functions'
import { LEERE_BELEGUNG, type BestellAenderung, type BestellAnsicht, type BestellEingabe, type BestellStatus, type Belegung, type EintragEingabe } from '../shared/bestellung'
import { pruefeBestellung, type VerwalteteBestellung } from './pruefeBestellung'

// Bestellungen. Anlegen, Ansehen und Stornieren laufen über Functions (ohne Konto, mit dem
// Schlüssel aus der E-Mail); die Bäckerei liest ihre Bestellungen direkt und setzt den Status.

/** Was für einen Liefertag schon vergeben ist. Fehlt das Dokument, ist noch nichts vergeben. */
export async function ladeBelegung(baeckereiId: string, tag: string): Promise<Belegung> {
  const d = await getDoc(doc(firestore(), 'belegung', `${baeckereiId}_${tag}`))
  if (!d.exists()) return LEERE_BELEGUNG
  const roh = d.data()
  const stueck: Record<string, number> = {}
  for (const [id, n] of Object.entries(roh.stueck ?? {})) if (typeof n === 'number') stueck[id] = n
  return { bestellungen: typeof roh.bestellungen === 'number' ? roh.bestellungen : 0, stueck }
}

export interface Bestaetigung {
  id: string
  nummer: string
  schluessel: string
}

export async function bestellen(eingabe: BestellEingabe): Promise<Bestaetigung> {
  await mitAppCheck()
  const aufruf = httpsCallable<BestellEingabe, Bestaetigung>(firebaseFunctions(), 'bestellen')
  return (await aufruf(eingabe)).data
}

/** Die Bäckerei trägt eine Bestellung für Kundschaft ein, die anruft oder im Geschäft bestellt. */
export async function bestellungEintragen(eingabe: EintragEingabe): Promise<{ id: string; nummer: string }> {
  const aufruf = httpsCallable<EintragEingabe, { id: string; nummer: string }>(firebaseFunctions(), 'bestellungEintragen')
  const ergebnis = (await aufruf(eingabe)).data
  zwischenspeicher = []
  return ergebnis
}

export async function bestellungAnsehen(id: string, schluessel: string): Promise<BestellAnsicht> {
  const aufruf = httpsCallable<{ id: string; schluessel: string }, BestellAnsicht>(firebaseFunctions(), 'bestellungAnsehen')
  return (await aufruf({ id, schluessel })).data
}

export async function bestellungAendern(id: string, schluessel: string, aenderung: BestellAenderung): Promise<void> {
  const aufruf = httpsCallable<{ id: string; schluessel: string; aenderung: BestellAenderung }, { ok: true }>(firebaseFunctions(), 'bestellungAendern')
  await aufruf({ id, schluessel, aenderung })
}

/** Ohne Schlüssel storniert die angemeldete Bäckerei. */
export async function bestellungStornieren(id: string, schluessel?: string): Promise<void> {
  const aufruf = httpsCallable<{ id: string; schluessel?: string }, { ok: true }>(firebaseFunctions(), 'bestellungStornieren')
  await aufruf({ id, schluessel })
  zwischenspeicher = []
}

export async function ladeBestellungen(baeckereiId: string, tag: string): Promise<VerwalteteBestellung[]> {
  const q = query(collection(firestore(), 'bestellungen'), where('baeckereiId', '==', baeckereiId), where('liefertag', '==', tag))
  return (await getDocs(q)).docs.map((d) => pruefeBestellung(d.id, d.data()))
}

/**
 * Alle Bestellungen einer Bäckerei mit Liefertag von `von` bis `bis` (je einschließlich, "2026-11-28")
 * – für Übersicht und Auswertung. Braucht den Index baeckereiId + liefertag (firestore.indexes.json).
 */
export async function ladeBestellungenZeitraum(baeckereiId: string, von: string, bis: string): Promise<VerwalteteBestellung[]> {
  const jetzt = Date.now()
  const treffer = zwischenspeicher.find((e) => e.baeckereiId === baeckereiId && e.von <= von && e.bis >= bis && jetzt - e.zeit < FRISCH_MS)
  if (treffer) return (await treffer.liste).filter((x) => x.liefertag >= von && x.liefertag <= bis)
  const q = query(
    collection(firestore(), 'bestellungen'),
    where('baeckereiId', '==', baeckereiId), where('liefertag', '>=', von), where('liefertag', '<=', bis), orderBy('liefertag'),
  )
  const liste = getDocs(q).then((r) => r.docs.map((d) => pruefeBestellung(d.id, d.data())))
  const eintrag = { baeckereiId, von, bis, zeit: jetzt, liste }
  zwischenspeicher = [...zwischenspeicher.filter((e) => jetzt - e.zeit < FRISCH_MS).slice(-3), eintrag]
  liste.catch(() => { zwischenspeicher = zwischenspeicher.filter((e) => e !== eintrag) })
  return liste
}

/**
 * Was Firmen von `von` bis `bis` auf Rechnung bekommen haben, für die Monatsaufstellung. Über die Zahlweise und nicht
 * je Firma: Eine Abfrage reicht für alle, ohne die Bestellungen der Haushalte zu lesen, und auch eine inzwischen
 * gelöschte Firma ist dabei – ihre letzte Rechnung steht ja noch aus. Immer frisch, denn danach wird abgerechnet.
 */
export async function ladeFirmenBestellungen(baeckereiId: string, von: string, bis: string): Promise<VerwalteteBestellung[]> {
  const q = query(
    collection(firestore(), 'bestellungen'),
    where('baeckereiId', '==', baeckereiId), where('zahlung', '==', 'rechnung'), where('liefertag', '>=', von), where('liefertag', '<=', bis), orderBy('liefertag'),
  )
  return (await getDocs(q)).docs.map((d) => pruefeBestellung(d.id, d.data())).filter((x) => x.firma)
}

/**
 * Übersicht und Auswertung lesen dieselben Bestellungen über Wochen und Monate – bei einer mittleren Bäckerei
 * Tausende Dokumente. Fünf Minuten lang bedient ein schon geladener, größerer Zeitraum jede Anfrage, die
 * hineinpasst: Reiter- und Zeitraumwechsel kosten dann keinen Lesezugriff. Die Bestellliste eines Tages
 * (ladeBestellungen) geht immer frisch an Firestore.
 */
const FRISCH_MS = 5 * 60_000
let zwischenspeicher: { baeckereiId: string; von: string; bis: string; zeit: number; liste: Promise<VerwalteteBestellung[]> }[] = []

export async function setzeStatus(id: string, status: Exclude<BestellStatus, 'storniert'>): Promise<void> {
  await updateDoc(doc(firestore(), 'bestellungen', id), { status })
  // Der Status zählt in der Auswertung (geliefert, Stornos): nach einer Änderung neu laden.
  zwischenspeicher = []
}
