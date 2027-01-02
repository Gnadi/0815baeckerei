import type { Firestore } from 'firebase-admin/firestore'
import { pruefeBestellEingabe } from '../../src/shared/bestellung'
import { eintragbareTage, gleicherTag } from '../../src/shared/liefertage'
import { darf, mitgliedschaftAus } from '../../src/shared/rechte'
import { ausSchluessel, tagSchluessel, wandzeit } from '../../src/shared/zeit'
import { BAECKEREIEN, istBaeckereiId } from './anlegen'
import {
  aboZaehlt, ABOS, BESTELLUNGEN, ladeKontext, legeAboAn, MAX_BESTELLUNGEN_PRO_EMAIL, pruefeVerfuegbar, schreibeBestellung, zaehltJeEmail,
  type BestellErgebnis, type Umgebung,
} from './bestellung'
import { neuerSchluessel } from './schluessel'

// Bestellungen, die die Bäckerei selbst einträgt: Stammkundschaft, die anruft oder einen
// Zettel im Geschäft abgibt. Sonst müsste die Bäckerei zwei Listen führen. Es gelten dieselben
// Grenzen wie auf dem Zettel (Kontingent, Kapazität, Lieferfenster), mit drei Unterschieden:
// Eintragen geht bis zum Backbeginn statt bis zum Bestellschluss, die E-Mail darf fehlen, und
// die Bäckerei bekommt keine Nachricht über ihren eigenen Eintrag.

/** Gibt es eine E-Mail, bekommt die Kundschaft die Bestätigung mit Link wie sonst auch. */
export async function trageEin(db: Firestore, uid: string, roh: unknown, u: Umgebung): Promise<BestellErgebnis> {
  const d = (typeof roh === 'object' && roh !== null ? roh : {}) as Record<string, unknown>
  const baeckereiId = d.baeckereiId
  if (!istBaeckereiId(baeckereiId)) return { ok: false, grund: 'baeckerei-fehlt' }
  const geprueft = pruefeBestellEingabe({ ...d, slug: '' }, { emailPflicht: false })
  if (!geprueft.ok) return geprueft
  const { korb, sprache } = geprueft.wert
  const email = geprueft.wert.daten.email.toLowerCase()
  // Ohne E-Mail gibt es keine Erinnerung – und damit auch nichts, das auf eine warten müsste.
  const daten = { ...geprueft.wert.daten, email, erinnern: geprueft.wert.daten.erinnern && !!email }
  const tag = ausSchluessel(geprueft.wert.liefertag)
  if (!tag) return { ok: false, grund: 'tag-nicht-bestellbar' }
  const jetzt = wandzeit(u.jetzt ?? new Date())
  const token = (u.token ?? neuerSchluessel)()

  return db.runTransaction(async (tx): Promise<BestellErgebnis> => {
    const [baeckerei, k, gleicheEmail, gleichesAbo] = await Promise.all([
      tx.get(db.collection(BAECKEREIEN).doc(baeckereiId)),
      ladeKontext(tx, db, baeckereiId, tagSchluessel(tag)),
      email
        ? tx.get(db.collection(BESTELLUNGEN).where('baeckereiId', '==', baeckereiId).where('liefertag', '==', tagSchluessel(tag)).where('kunde.email', '==', email))
        : Promise.resolve(null),
      daten.abo && email
        ? tx.get(db.collection(ABOS).where('baeckereiId', '==', baeckereiId).where('kunde.email', '==', email).where('wochentag', '==', tag.getDay()))
        : Promise.resolve(null),
    ])
    if (!darf(mitgliedschaftAus(baeckerei.data(), uid), 'bestellungen')) return { ok: false, grund: 'nicht-erlaubt' }
    if (!k) return { ok: false, grund: 'baeckerei-fehlt' }

    if (!eintragbareTage(jetzt, k.e).some((t) => gleicherTag(t, tag))) return { ok: false, grund: 'tag-nicht-bestellbar' }
    if (!k.e.zeitfenster.includes(daten.zeit)) return { ok: false, grund: 'zeit-ungueltig' }
    if (daten.zahlung === 'karte' && !k.e.kartenzahlung) return { ok: false, grund: 'zahlung-ungueltig' }
    const fehlt = pruefeVerfuegbar(k, korb)
    if (fehlt?.grund === 'produkt-fehlt') return { ok: false, ...fehlt }
    if (k.e.kapazitaet > 0 && k.bestellungenBisher >= k.e.kapazitaet) return { ok: false, grund: 'voll' }
    if (fehlt) return { ok: false, ...fehlt }
    // Dieselbe Grenze wie auf dem Zettel: Jede Bestellung mit E-Mail verschickt eine Bestätigung.
    if (gleicheEmail && gleicheEmail.docs.filter((x) => zaehltJeEmail(x.data())).length >= MAX_BESTELLUNGEN_PRO_EMAIL) {
      return { ok: false, grund: 'zu-viele-bestellungen' }
    }
    if (gleichesAbo?.docs.some((x) => aboZaehlt(x.data().status))) return { ok: false, grund: 'abo-schon-da' }

    const abo = daten.abo ? { id: db.collection(ABOS).doc().id, token: (u.token ?? neuerSchluessel)(), neu: true } : undefined
    const { id, nummer } = schreibeBestellung(tx, db, k, u, { tag, korb, daten, sprache, token, abo, eingetragenVon: uid })
    if (abo) legeAboAn(tx, db, k, u, { id: abo.id, token: abo.token, tag, korb, daten, sprache, eingetragenVon: uid, bestaetigt: true })
    return { ok: true, id, nummer, token, abo: abo ? { id: abo.id, token: abo.token } : undefined }
  })
}
