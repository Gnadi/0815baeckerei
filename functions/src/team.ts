import { EMAIL_MUSTER } from '../../src/shared/email'
import type { DocumentData, DocumentReference, Firestore, Transaction } from 'firebase-admin/firestore'
import { bereinigeRechte, darf, kontoBaeckereien, mitgliedschaftAus, type Recht, type Rolle } from '../../src/shared/rechte'
import { BAECKEREIEN, istBaeckereiId, KONTEN } from './anlegen'
import type { Umgebung } from './bestellung'
import { hash, neuerSchluessel } from './schluessel'
import { einladungsMail, MAIL } from './mail'

// Das Team einer Bäckerei: einladen, annehmen, Rolle und Rechte ändern, entfernen.
// Jede dieser Aktionen ist eine Transaktion in einer Function: Sie liest die Bäckerei, entscheidet und schreibt
// alles oder nichts – zwei Inhaberinnen, die sich gleichzeitig gegenseitig entfernen, lassen so nie eine Bäckerei
// ohne Inhaberin zurück.
// Der Browser ändert `mitglieder` und `rechte` nie selbst (firestore.rules).

export const EINLADUNGEN = 'einladungen'
const EINLADUNG_TAGE = 7
const MAX_OFFENE_EINLADUNGEN = 20

const ID = /^[A-Za-z0-9_-]{1,128}$/

/** Wer ruft auf – aus dem geprüften ID-Token, nie aus der Anfrage. */
export interface Anrufer {
  uid: string
  email: string
  bestaetigt: boolean
}

export type TeamFehler =
  | 'nicht-erlaubt' | 'eingabe-ungueltig' | 'zu-viele-einladungen' | 'schon-im-team' | 'einladung-ungueltig'
  | 'falsche-email' | 'email-nicht-bestaetigt' | 'letzte-inhaberin' | 'nicht-gefunden'

export type TeamErgebnis<T = unknown> = ({ ok: true } & T) | { ok: false; grund: TeamFehler }

const objekt = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {})
const rolleAus = (v: unknown): Rolle | null => (v === 'inhaber' || v === 'mitarbeit' ? v : null)
const anzahlInhaber = (b: DocumentData) => Object.values(objekt(b.mitglieder)).filter((r) => r === 'inhaber').length

/**
 * Geht die Benachrichtigung über neue Bestellungen (mit Name und Adresse der Kundschaft) an ein Mitglied,
 * das gerade entfernt wird oder das Recht „bestellungen“ verliert, kommt sie sonst weiter bei ihm an.
 * Dann geht sie an eine andere Inhaberin; gibt es keine mit E-Mail, wird sie abgeschaltet.
 * Nur lesen – das Ergebnis kommt in das Update der Bäckerei (Transaktionen lesen vor dem Schreiben).
 */
async function benachrichtigungOhne(tx: Transaction, bRef: DocumentReference, bd: DocumentData, uid: string): Promise<Record<string, unknown>> {
  const b = objekt(bd.benachrichtigung)
  const an = typeof b.email === 'string' ? b.email.trim().toLowerCase() : ''
  if (!an) return {}
  const eigene = (await tx.get(bRef.collection('team').doc(uid))).data()?.email
  if (typeof eigene !== 'string' || eigene.toLowerCase() !== an) return {}
  const andere = Object.entries(objekt(bd.mitglieder)).find(([u, r]) => r === 'inhaber' && u !== uid)?.[0]
  const ersatz = andere ? (await tx.get(bRef.collection('team').doc(andere))).data()?.email : undefined
  return typeof ersatz === 'string' && ersatz
    ? { benachrichtigung: { email: ersatz.toLowerCase(), bestellungen: b.bestellungen === true } }
    : { benachrichtigung: { email: '', bestellungen: false } }
}

/** Neue Karten für `mitglieder` und `rechte` – ganz geschrieben, damit nichts aus firebase-admin nötig ist. */
function mitMitglied(b: DocumentData, uid: string, rolle: Rolle | null, rechte: Recht[]) {
  const mitglieder = { ...objekt(b.mitglieder) }
  const alleRechte = { ...objekt(b.rechte) }
  if (rolle) mitglieder[uid] = rolle
  else delete mitglieder[uid]
  if (rolle === 'mitarbeit') alleRechte[uid] = rechte
  else delete alleRechte[uid]
  return { mitglieder, rechte: alleRechte }
}

/**
 * Lädt jemanden per E-Mail ein. Der Schlüssel steht nur im Link der E-Mail; gespeichert wird
 * sein Hash als Dokument-ID. Nur wer das Recht „team“ hat (Inhaber:innen).
 */
export async function ladeEin(db: Firestore, anrufer: Anrufer, roh: unknown, u: Umgebung): Promise<TeamErgebnis<{ id: string }>> {
  const d = objekt(roh)
  const email = typeof d.email === 'string' ? d.email.trim().toLowerCase() : ''
  const rolle = rolleAus(d.rolle)
  if (!istBaeckereiId(d.baeckereiId) || !EMAIL_MUSTER.test(email) || email.length > 120 || !rolle) {
    return { ok: false, grund: 'eingabe-ungueltig' }
  }
  const rechte = rolle === 'mitarbeit' ? bereinigeRechte(d.rechte) : []
  const jetzt = u.jetzt ?? new Date()
  const token = (u.token ?? neuerSchluessel)()
  const ref = db.collection(BAECKEREIEN).doc(d.baeckereiId)

  return db.runTransaction(async (tx): Promise<TeamErgebnis<{ id: string }>> => {
    const [b, imTeam, offen] = await Promise.all([
      tx.get(ref),
      tx.get(ref.collection('team').where('email', '==', email)),
      tx.get(db.collection(EINLADUNGEN).where('baeckereiId', '==', d.baeckereiId).where('benutzt', '==', false)),
    ])
    const bd = b.data()
    if (!bd || !darf(mitgliedschaftAus(bd, anrufer.uid), 'team')) return { ok: false, grund: 'nicht-erlaubt' }
    if (!imTeam.empty) return { ok: false, grund: 'schon-im-team' }
    const nochOffen = offen.docs.filter((x) => (x.data().ablauf?.toDate?.() ?? new Date(0)) > jetzt)
    if (nochOffen.length >= MAX_OFFENE_EINLADUNGEN) return { ok: false, grund: 'zu-viele-einladungen' }

    const ablauf = new Date(jetzt.getTime() + EINLADUNG_TAGE * 86_400_000)
    const id = hash(token)
    tx.set(db.collection(EINLADUNGEN).doc(id), {
      baeckereiId: d.baeckereiId, slug: bd.slug, baeckereiName: bd.name,
      email, rolle, rechte, erstelltVon: anrufer.uid, erstelltAm: jetzt, ablauf,
      epoche: typeof bd.einladungsEpoche === 'number' ? bd.einladungsEpoche : 0, benutzt: false,
    })
    tx.set(db.collection(MAIL).doc(), einladungsMail({
      an: email, baeckereiName: String(bd.name), sprache: bd.sprache === 'en' ? 'en' : 'de', rolle, rechte, ablauf,
      link: `${u.url(String(bd.slug))}/einladung?k=${token}`,
    }))
    return { ok: true, id }
  })
}

/** Ist die Einladung noch gültig? Liest Bäckerei und Einladung und sagt nicht, warum nicht. */
function gueltig(e: DocumentData | undefined, b: DocumentData | undefined, jetzt: Date): boolean {
  if (!e || !b || e.benutzt) return false
  if ((e.ablauf?.toDate?.() ?? new Date(0)) <= jetzt) return false
  return e.epoche === (typeof b.einladungsEpoche === 'number' ? b.einladungsEpoche : 0)
}

/** Was jemand mit dem Link vor dem Anmelden sieht: für welche Bäckerei, welche Adresse, welche Rolle. */
export async function sieheEinladung(db: Firestore, token: unknown, jetzt = new Date()) {
  if (typeof token !== 'string' || !token || token.length > 200) return null
  const e = (await db.collection(EINLADUNGEN).doc(hash(token)).get()).data()
  const b = e ? (await db.collection(BAECKEREIEN).doc(String(e.baeckereiId)).get()).data() : undefined
  if (!e || !gueltig(e, b, jetzt)) return null
  return { baeckereiName: String(e.baeckereiName), email: String(e.email), rolle: e.rolle as Rolle, rechte: bereinigeRechte(e.rechte) }
}

/**
 * Nimmt eine Einladung an: nur mit bestätigter E-Mail, und nur, wenn es die eingeladene ist –
 * ein weitergeleiteter Link macht sonst die falsche Person zum Teammitglied. Die Einladung
 * wird in derselben Transaktion verbraucht, also nie zweimal eingelöst.
 */
export async function nimmAn(db: Firestore, anrufer: Anrufer, token: unknown, jetzt = new Date()): Promise<TeamErgebnis<{ slug: string }>> {
  if (!anrufer.bestaetigt) return { ok: false, grund: 'email-nicht-bestaetigt' }
  if (typeof token !== 'string' || !token || token.length > 200) return { ok: false, grund: 'einladung-ungueltig' }
  const eRef = db.collection(EINLADUNGEN).doc(hash(token))

  return db.runTransaction(async (tx): Promise<TeamErgebnis<{ slug: string }>> => {
    const e = (await tx.get(eRef)).data()
    if (!e) return { ok: false, grund: 'einladung-ungueltig' }
    const bRef = db.collection(BAECKEREIEN).doc(String(e.baeckereiId))
    const kRef = db.collection(KONTEN).doc(anrufer.uid)
    const [b, konto] = await Promise.all([tx.get(bRef), tx.get(kRef)])
    const bd = b.data()
    if (!gueltig(e, bd, jetzt) || !bd) return { ok: false, grund: 'einladung-ungueltig' }
    if (String(e.email) !== anrufer.email.toLowerCase()) return { ok: false, grund: 'falsche-email' }

    const rolle = rolleAus(e.rolle) ?? 'mitarbeit'
    const rechte = bereinigeRechte(e.rechte)
    // Wer schon im Team ist, behält seine Rolle; die Einladung ist trotzdem verbraucht.
    if (!mitgliedschaftAus(bd, anrufer.uid)) {
      tx.update(bRef, mitMitglied(bd, anrufer.uid, rolle, rechte))
      tx.set(bRef.collection('team').doc(anrufer.uid), { email: anrufer.email.toLowerCase(), rolle, rechte, seit: jetzt })
      tx.set(kRef, { baeckereien: { ...kontoBaeckereien(konto.data()), [bRef.id]: { slug: String(bd.slug), rolle } } })
    }
    tx.update(eRef, { benutzt: true, benutztVon: anrufer.uid, benutztAm: jetzt })
    return { ok: true, slug: String(bd.slug) }
  })
}

/** Rolle und Rechte eines Mitglieds ändern. Die letzte Inhaberin bleibt Inhaberin. */
export async function aendereMitglied(db: Firestore, anrufer: Anrufer, roh: unknown): Promise<TeamErgebnis> {
  const d = objekt(roh)
  const rolle = rolleAus(d.rolle)
  if (!istBaeckereiId(d.baeckereiId) || typeof d.uid !== 'string' || !ID.test(d.uid) || !rolle) {
    return { ok: false, grund: 'eingabe-ungueltig' }
  }
  const uid = d.uid
  const rechte = rolle === 'mitarbeit' ? bereinigeRechte(d.rechte) : []
  const bRef = db.collection(BAECKEREIEN).doc(d.baeckereiId)
  const kRef = db.collection(KONTEN).doc(uid)

  return db.runTransaction(async (tx): Promise<TeamErgebnis> => {
    const [b, konto] = await Promise.all([tx.get(bRef), tx.get(kRef)])
    const bd = b.data()
    if (!bd || !darf(mitgliedschaftAus(bd, anrufer.uid), 'team')) return { ok: false, grund: 'nicht-erlaubt' }
    const bisher = mitgliedschaftAus(bd, uid)
    if (!bisher) return { ok: false, grund: 'nicht-gefunden' }
    if (bisher.rolle === 'inhaber' && rolle !== 'inhaber' && anzahlInhaber(bd) <= 1) return { ok: false, grund: 'letzte-inhaberin' }
    const verliertBestellungen = rolle === 'mitarbeit' && !rechte.includes('bestellungen')
    const benachrichtigung = verliertBestellungen ? await benachrichtigungOhne(tx, bRef, bd, uid) : {}
    // Verliert jemand die Rolle Inhaberin oder ein Recht, gelten offene Einladungen nicht mehr – auch die,
    // die diese Person selbst verschickt hat. Sonst könnte sie sich mit einer zweiten eigenen Adresse
    // als Inhaberin zurückholen und die anderen entfernen.
    const verliert = (bisher.rolle === 'inhaber' && rolle !== 'inhaber')
      || (bisher.rolle === 'mitarbeit' && rolle === 'mitarbeit' && bisher.rechte.some((r) => !rechte.includes(r)))
    const epoche = verliert ? { einladungsEpoche: (typeof bd.einladungsEpoche === 'number' ? bd.einladungsEpoche : 0) + 1 } : {}

    tx.update(bRef, { ...mitMitglied(bd, uid, rolle, rechte), ...benachrichtigung, ...epoche })
    tx.set(bRef.collection('team').doc(uid), { rolle, rechte }, { merge: true })
    const eintraege = kontoBaeckereien(konto.data())
    if (eintraege[bRef.id]) tx.set(kRef, { baeckereien: { ...eintraege, [bRef.id]: { ...eintraege[bRef.id], rolle } } })
    return { ok: true }
  })
}

/**
 * Entfernt ein Mitglied – durch eine Inhaberin oder sich selbst („Team verlassen“). Die letzte
 * Inhaberin bleibt. Die Einladungs-Epoche steigt: Links, die noch offen sind (auch von der
 * entfernten Person verschickte), gelten nicht mehr. Weil die Regeln das Bäckerei-Dokument
 * lesen statt eines Tokens, ist der Zugriff sofort weg.
 */
export async function entferneMitglied(db: Firestore, anrufer: Anrufer, roh: unknown): Promise<TeamErgebnis> {
  const d = objekt(roh)
  if (!istBaeckereiId(d.baeckereiId) || typeof d.uid !== 'string' || !ID.test(d.uid)) {
    return { ok: false, grund: 'eingabe-ungueltig' }
  }
  const uid = d.uid
  const bRef = db.collection(BAECKEREIEN).doc(d.baeckereiId)
  const kRef = db.collection(KONTEN).doc(uid)

  return db.runTransaction(async (tx): Promise<TeamErgebnis> => {
    const [b, konto] = await Promise.all([tx.get(bRef), tx.get(kRef)])
    const bd = b.data()
    const selbst = anrufer.uid === uid
    if (!bd || (!selbst && !darf(mitgliedschaftAus(bd, anrufer.uid), 'team'))) return { ok: false, grund: 'nicht-erlaubt' }
    const bisher = mitgliedschaftAus(bd, uid)
    if (!bisher) return { ok: false, grund: 'nicht-gefunden' }
    if (bisher.rolle === 'inhaber' && anzahlInhaber(bd) <= 1) return { ok: false, grund: 'letzte-inhaberin' }

    const epoche = (typeof bd.einladungsEpoche === 'number' ? bd.einladungsEpoche : 0) + 1
    const benachrichtigung = await benachrichtigungOhne(tx, bRef, bd, uid)
    tx.update(bRef, { ...mitMitglied(bd, uid, null, []), einladungsEpoche: epoche, ...benachrichtigung })
    tx.delete(bRef.collection('team').doc(uid))
    const eintraege = kontoBaeckereien(konto.data())
    delete eintraege[bRef.id]
    tx.set(kRef, { baeckereien: eintraege })
    return { ok: true }
  })
}

export async function zieheEinladungZurueck(db: Firestore, anrufer: Anrufer, roh: unknown): Promise<TeamErgebnis> {
  const d = objekt(roh)
  if (!istBaeckereiId(d.baeckereiId) || typeof d.id !== 'string' || !/^[0-9a-f]{64}$/.test(d.id)) {
    return { ok: false, grund: 'eingabe-ungueltig' }
  }
  const eRef = db.collection(EINLADUNGEN).doc(d.id)
  const bRef = db.collection(BAECKEREIEN).doc(d.baeckereiId)
  return db.runTransaction(async (tx): Promise<TeamErgebnis> => {
    const [e, b] = await Promise.all([tx.get(eRef), tx.get(bRef)])
    if (!darf(mitgliedschaftAus(b.data(), anrufer.uid), 'team')) return { ok: false, grund: 'nicht-erlaubt' }
    if (e.data()?.baeckereiId !== d.baeckereiId) return { ok: false, grund: 'nicht-gefunden' }
    tx.delete(eRef)
    return { ok: true }
  })
}
