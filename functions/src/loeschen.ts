import type { DocumentData, Firestore, Query } from 'firebase-admin/firestore'
import { kontoBaeckereien, mitgliedschaftAus } from '../../src/shared/rechte'
import { bereinigeKontakt } from '../../src/shared/bereinigen'
import { bereinigeFirma } from '../../src/shared/firma'
import { tagSchluessel, wandzeit, ausSchluessel } from '../../src/shared/zeit'
import { kundeAus } from './abo'
import { BAECKEREIEN, istBaeckereiId, KONTEN, SUBDOMAINS } from './anlegen'
import { ABOS, BELEGUNG, BESTELLUNGEN } from './bestellung'
import type { Ablage } from './fotos'
import { FIRMEN } from './firmen'
import { aboMail, firmenEndeMail, firmenStornoMail, stornoMail, verschicke } from './mail'
import { SEITEN } from './spiegel'
import { EINLADUNGEN, entferneMitglied, type Anrufer } from './team'

// Selbst löschen (DSGVO Art. 17): eine Bäckerei samt allem, was an ihr hängt, und ein Konto.
// Wie die anderen Module: Firestore und Storage kommen als Parameter (tests/emulator/).
// Eine Bäckerei zu löschen dauert mehrere Schritte. Zuerst wird sie als `geloescht` markiert: Ab dann
// nimmt sie keine Bestellungen mehr an (die öffentliche Seite verschwindet, spiegel.ts) und Abos laufen
// nicht mehr. Bricht etwas mittendrin ab, setzt ein zweiter Aufruf dort fort – das Dokument der
// Bäckerei geht als Letztes.

export type LoeschErgebnis = { ok: true } | { ok: false; grund: 'eingabe-ungueltig' | 'nicht-erlaubt' | 'bestaetigung-falsch' | 'letzte-inhaberin' }

const STAPEL = 400

async function loescheAlle(db: Firestore, q: Query): Promise<number> {
  let gesamt = 0
  for (;;) {
    const treffer = await q.limit(STAPEL).get()
    if (treffer.empty) return gesamt
    const batch = db.batch()
    treffer.docs.forEach((d) => batch.delete(d.ref))
    await batch.commit()
    gesamt += treffer.size
  }
}

/** Schreibt Nachrichten in kleinen Stapeln: Ein Batch fasst höchstens 500 Schreibvorgänge. */
async function schreibeMails(db: Firestore, mails: Parameters<typeof verschicke>[2][]) {
  for (let i = 0; i < mails.length; i += STAPEL) {
    const batch = db.batch()
    mails.slice(i, i + STAPEL).forEach((m) => verschicke(batch, db, m))
    await batch.commit()
  }
}

/**
 * Löscht eine Bäckerei. Nur Inhaber:innen, und nur mit ihrer Adresse (`slug`) als Bestätigung – so
 * löscht kein falscher Klick und kein vertauschter Tab. Die Kundschaft offener Bestellungen und
 * laufender Abos und die Firmen bekommen Bescheid; dann gehen Bestellungen, Abos, Firmen, Belegung,
 * Einladungen, Team, Sortiment, Adressen, öffentliche Seite, Logos und Fotos.
 */
export async function loescheBaeckerei(db: Firestore, ablage: Ablage, anrufer: { uid: string }, roh: unknown, jetzt = new Date()): Promise<LoeschErgebnis> {
  const d = (typeof roh === 'object' && roh !== null ? roh : {}) as Record<string, unknown>
  if (!istBaeckereiId(d.baeckereiId) || typeof d.slug !== 'string') return { ok: false, grund: 'eingabe-ungueltig' }
  const id = d.baeckereiId
  const ref = db.collection(BAECKEREIEN).doc(id)

  const markiert = await db.runTransaction(async (tx): Promise<LoeschErgebnis | DocumentData> => {
    const bd = (await tx.get(ref)).data()
    if (!bd || mitgliedschaftAus(bd, anrufer.uid)?.rolle !== 'inhaber') return { ok: false, grund: 'nicht-erlaubt' }
    if (d.slug !== bd.slug) return { ok: false, grund: 'bestaetigung-falsch' }
    tx.update(ref, { geloescht: true, geloeschtAm: jetzt, geloeschtVon: anrufer.uid })
    return bd
  })
  if ('ok' in markiert) return markiert as LoeschErgebnis
  const bd = markiert

  // Die öffentliche Seite sofort weg: bestelle prüft gegen sie und lehnt ohne sie ab.
  await db.collection(SEITEN).doc(id).delete()

  // Kundschaft benachrichtigen, bevor die Daten gehen. Unbestätigte Abos bekommen keine E-Mail –
  // die Adresse ist ja nicht bestätigt.
  const heute = tagSchluessel(wandzeit(jetzt))
  const abos = await db.collection(ABOS).where('baeckereiId', '==', id).get()
  const offen = await db.collection(BESTELLUNGEN).where('baeckereiId', '==', id).where('liefertag', '>=', heute).get()
  const firmen = await db.collection(FIRMEN).where('baeckereiId', '==', id).get()
  const k = bereinigeKontakt(bd.kontakt)
  const kontakt = k && { telefon: k.telefon, email: k.email }
  await schreibeMails(db, [
    ...firmen.docs.map((f) => firmenEndeMail({ baeckereiName: String(bd.name ?? ''), kontakt, marke: null, firma: bereinigeFirma(f.data()) })),
    ...abos.docs.filter((a) => a.data().status === 'aktiv' || a.data().status === 'pausiert').map((a) => aboMail(kundeAus(a.data()), 'beendet', {})),
    ...offen.docs
      .map((b) => b.data())
      // Was nur der Wochenplan einer Firma angelegt hat, deckt schon ihre eine E-Mail oben ab – sonst wären es hunderte.
      .filter((b) => (b.status === 'neu' || b.status === 'gepackt') && b.ausDauer !== true && ausSchluessel(b.liefertag))
      .map((b) => {
        const post = {
          nummer: String(b.nummer), baeckereiName: String(b.baeckereiName ?? bd.name ?? ''), sprache: b.sprache === 'en' ? 'en' as const : 'de' as const,
          liefertag: ausSchluessel(b.liefertag)!, kunde: b.kunde, kontakt: b.kontakt ?? null, marke: b.marke ?? null,
        }
        return b.firmaId ? firmenStornoMail(post) : stornoMail(post, 'baeckerei')
      }),
  ])

  await loescheAlle(db, db.collection(BESTELLUNGEN).where('baeckereiId', '==', id))
  await loescheAlle(db, db.collection(ABOS).where('baeckereiId', '==', id))
  await loescheAlle(db, db.collection(FIRMEN).where('baeckereiId', '==', id))
  await loescheAlle(db, db.collection(BELEGUNG).where('baeckereiId', '==', id))
  await loescheAlle(db, db.collection(EINLADUNGEN).where('baeckereiId', '==', id))
  await loescheAlle(db, db.collection(SUBDOMAINS).where('baeckereiId', '==', id))
  await loescheAlle(db, ref.collection('produkte'))

  // Die Mitglieder verlieren den Eintrag in ihrem Konto. Wer sonst nirgends Mitglied ist, behält ein
  // leeres Konto und kann eine neue Bäckerei anlegen oder es selbst löschen.
  const team = await ref.collection('team').get()
  const uids = new Set([...Object.keys(typeof bd.mitglieder === 'object' && bd.mitglieder ? bd.mitglieder : {}), ...team.docs.map((t) => t.id)])
  for (const uid of uids) {
    const kRef = db.collection(KONTEN).doc(uid)
    await db.runTransaction(async (tx) => {
      const konto = await tx.get(kRef)
      if (!konto.exists) return
      const eintraege = kontoBaeckereien(konto.data())
      delete eintraege[id]
      tx.set(kRef, { baeckereien: eintraege })
    })
  }
  await loescheAlle(db, ref.collection('team'))

  for (const ordner of [`logos/${id}`, `fotos/${id}`]) {
    for (const datei of await ablage.liste(ordner)) await ablage.loesche(datei.pfad)
  }

  await ref.delete()
  // Falls ein Trigger die Seite inzwischen noch einmal geschrieben hat.
  await db.collection(SEITEN).doc(id).delete()
  return { ok: true }
}

/**
 * Löscht die Daten eines Kontos in Firestore: alle Mitgliedschaften und den Eintrag in `konten/`.
 * Das Konto in Firebase Authentication löscht danach die Function (index.ts). Wer letzte Inhaberin einer
 * Bäckerei ist, muss sie vorher löschen oder jemanden zur Inhaberin machen – sonst bliebe eine
 * Bäckerei ohne Verantwortliche zurück.
 */
export async function loescheKonto(db: Firestore, anrufer: Anrufer): Promise<LoeschErgebnis> {
  const kRef = db.collection(KONTEN).doc(anrufer.uid)
  const ids = Object.keys(kontoBaeckereien((await kRef.get()).data()))
  const baeckereien = await Promise.all(ids.map(async (id) => ({ id, d: (await db.collection(BAECKEREIEN).doc(id).get()).data() })))
  for (const { d } of baeckereien) {
    if (!d || mitgliedschaftAus(d, anrufer.uid)?.rolle !== 'inhaber') continue
    const inhaber = Object.values(typeof d.mitglieder === 'object' && d.mitglieder ? d.mitglieder : {}).filter((r) => r === 'inhaber').length
    if (inhaber <= 1) return { ok: false, grund: 'letzte-inhaberin' }
  }
  for (const { id, d } of baeckereien) {
    if (d && mitgliedschaftAus(d, anrufer.uid)) {
      const e = await entferneMitglied(db, anrufer, { baeckereiId: id, uid: anrufer.uid })
      // Inzwischen zur letzten Inhaberin geworden (jemand anderes ist gleichzeitig gegangen).
      if (!e.ok && e.grund === 'letzte-inhaberin') return { ok: false, grund: 'letzte-inhaberin' }
    }
  }
  await kRef.delete()
  return { ok: true }
}
