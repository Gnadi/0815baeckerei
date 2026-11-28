import type { DocumentReference, Firestore } from 'firebase-admin/firestore'
import { ADRESS_WECHSEL, wechselImJahr, WEITERLEITUNG_TAGE } from '../../src/shared/adresse'
import { darf, kontoBaeckereien, mitgliedschaftAus } from '../../src/shared/rechte'
import { istReserviert, istSlug } from '../../src/shared/subdomain'
import { BAECKEREIEN, KONTEN, SUBDOMAINS } from './anlegen'
import { SEITEN } from './spiegel'

// Die Adresse (Subdomain) einer Bäckerei ändern. Die alte Adresse leitet danach zwölf Monate
// weiter und bleibt so lange für niemand anderen frei: Flyer, Lesezeichen und Links in alten
// E-Mails führen weiter zur richtigen Bäckerei und nie zu einer fremden.
// Wie die anderen Module: Firestore kommt als Parameter (tests/emulator/).

export type AdressErgebnis =
  | { ok: true; slug: string }
  | { ok: false; grund: 'nicht-erlaubt' | 'eingabe-ungueltig' | 'adresse-ungueltig' | 'adresse-reserviert' | 'adresse-vergeben' | 'gleiche-adresse' | 'zu-oft' }

const TAG = 86_400_000

export async function aendereAdresse(db: Firestore, wer: { uid: string }, roh: unknown, jetzt = new Date()): Promise<AdressErgebnis> {
  const d = (typeof roh === 'object' && roh !== null ? roh : {}) as Record<string, unknown>
  if (typeof d.baeckereiId !== 'string' || !d.baeckereiId || d.baeckereiId.length > 100 || typeof d.slug !== 'string') {
    return { ok: false, grund: 'eingabe-ungueltig' }
  }
  const baeckereiId = d.baeckereiId
  const neu = d.slug.trim().toLowerCase()
  if (!istSlug(neu)) return { ok: false, grund: 'adresse-ungueltig' }
  if (istReserviert(neu)) return { ok: false, grund: 'adresse-reserviert' }

  const baeckereiRef = db.collection(BAECKEREIEN).doc(baeckereiId)
  const neuRef = db.collection(SUBDOMAINS).doc(neu)
  const seiteRef = db.collection(SEITEN).doc(baeckereiId)

  return db.runTransaction(async (tx): Promise<AdressErgebnis> => {
    const [bDok, neuDok, seiteDok, eigene] = await Promise.all([
      tx.get(baeckereiRef),
      tx.get(neuRef),
      tx.get(seiteRef),
      // Alle Adressen dieser Bäckerei: die jetzige und frühere, die noch weiterleiten.
      tx.get(db.collection(SUBDOMAINS).where('baeckereiId', '==', baeckereiId)),
    ])
    const b = bDok.data()
    if (!b || !darf(mitgliedschaftAus(b, wer.uid), 'adresse')) return { ok: false, grund: 'nicht-erlaubt' }
    const alt = String(b.slug ?? '')
    if (neu === alt) return { ok: false, grund: 'gleiche-adresse' }
    const bisher = wechselImJahr(b.adressWechsel, jetzt)
    if (bisher.length >= ADRESS_WECHSEL) return { ok: false, grund: 'zu-oft' }
    // Eine eigene frühere Adresse darf man zurückholen; jede andere vergebene nicht.
    const n = neuDok.data()
    if (neuDok.exists && !(n?.baeckereiId === baeckereiId && typeof n?.weiterleitung === 'string')) {
      return { ok: false, grund: 'adresse-vergeben' }
    }
    const mitglieder = Object.keys(typeof b.mitglieder === 'object' && b.mitglieder ? b.mitglieder : {})
    const konten = await Promise.all(mitglieder.map((uid) => tx.get(db.collection(KONTEN).doc(uid))))

    const bis = new Date(jetzt.getTime() + WEITERLEITUNG_TAGE * TAG)
    tx.set(neuRef, { baeckereiId, vergebenAm: jetzt })
    // Frühere Adressen zeigen direkt auf die neue, damit nie eine Kette entsteht. Ihre Frist bleibt.
    for (const fruehere of eigene.docs) {
      if (fruehere.id === neu || fruehere.id === alt) continue
      tx.update(fruehere.ref, { weiterleitung: neu })
    }
    // Die bisherige Adresse behält die baeckereiId: Ein Zettel, der noch offen ist, kann weiter bestellen.
    if (alt) tx.set(db.collection(SUBDOMAINS).doc(alt), { baeckereiId, weiterleitung: neu, bis, vergebenAm: jetzt })
    tx.update(baeckereiRef, { slug: neu, adressWechsel: [...bisher, jetzt] })
    // Die öffentliche Seite gleich mit, damit Links in E-Mails ab sofort die neue Adresse nennen.
    if (seiteDok.exists) tx.update(seiteRef, { slug: neu })
    konten.forEach((k) => {
      const liste = kontoBaeckereien(k.data())
      if (!liste[baeckereiId]) return
      tx.set(k.ref as DocumentReference, { baeckereien: { ...liste, [baeckereiId]: { ...liste[baeckereiId], slug: neu } } })
    })
    return { ok: true, slug: neu }
  })
}

/** Gibt abgelaufene Weiterleitungen frei (regelmäßige Function). */
export async function raeumeWeiterleitungenAuf(db: Firestore, jetzt = new Date()): Promise<number> {
  const abgelaufen = await db.collection(SUBDOMAINS).where('bis', '<=', jetzt).limit(400).get()
  if (abgelaufen.empty) return 0
  const batch = db.batch()
  abgelaufen.docs.forEach((x) => batch.delete(x.ref))
  await batch.commit()
  return abgelaufen.size
}
