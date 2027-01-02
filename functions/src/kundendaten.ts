import type { DocumentData, Firestore } from 'firebase-admin/firestore'
import { darf, mitgliedschaftAus } from '../../src/shared/rechte'
import { tagSchluessel, wandzeit } from '../../src/shared/zeit'
import { BAECKEREIEN, istBaeckereiId } from './anlegen'
import { ABOS, BESTELLUNGEN } from './bestellung'
import { FIRMEN } from './firmen'

// Auskunft und Löschung für die Kundschaft einer Bäckerei (DSGVO Art. 15 und 17). Verantwortlich ist die
// Bäckerei; ohne dieses Werkzeug ginge beides nur von Hand in der Firebase-Konsole. Gesucht wird nach der
// E-Mail-Adresse, und nur in der eigenen Bäckerei, mit dem Recht „bestellungen“.
// Wie die anderen Module: Firestore kommt als Parameter (tests/emulator/).

export type KundendatenErgebnis =
  | { ok: true; bestellungen: DocumentData[]; abos: DocumentData[]; firmen: DocumentData[] }
  | { ok: false; grund: 'eingabe-ungueltig' | 'nicht-erlaubt' | 'noch-offen' }
export type KundendatenLoeschErgebnis =
  | { ok: true; bestellungen: number; abos: number }
  | { ok: false; grund: 'eingabe-ungueltig' | 'nicht-erlaubt' | 'noch-offen' }

const EMAIL = /^[^\s@<>,;"]{1,64}@[^\s@<>,;"]{1,190}$/

async function treffer(db: Firestore, anrufer: { uid: string }, roh: unknown) {
  const d = (typeof roh === 'object' && roh !== null ? roh : {}) as Record<string, unknown>
  const email = typeof d.email === 'string' ? d.email.trim().toLowerCase() : ''
  if (!istBaeckereiId(d.baeckereiId) || !EMAIL.test(email)) return { grund: 'eingabe-ungueltig' as const }
  const b = (await db.collection(BAECKEREIEN).doc(d.baeckereiId).get()).data()
  if (!darf(mitgliedschaftAus(b, anrufer.uid), 'bestellungen')) return { grund: 'nicht-erlaubt' as const }
  const [bestellungen, abos, firmen] = await Promise.all([
    db.collection(BESTELLUNGEN).where('baeckereiId', '==', d.baeckereiId).where('kunde.email', '==', email).get(),
    db.collection(ABOS).where('baeckereiId', '==', d.baeckereiId).where('kunde.email', '==', email).get(),
    db.collection(FIRMEN).where('baeckereiId', '==', d.baeckereiId).where('email', '==', email).get(),
  ])
  return { bestellungen: bestellungen.docs, abos: abos.docs, firmen: firmen.docs }
}

/** Was eine Bestellung oder ein Abo an Personen- und Bestelldaten enthält – ohne Schlüssel-Hashes. */
function auskunft(d: DocumentData): DocumentData {
  const { zugangHash: _z, zugangHashes: _zs, ...rest } = d
  return JSON.parse(JSON.stringify(rest, (_k, v) => (v && typeof v.toDate === 'function' ? v.toDate().toISOString() : v)))
}

/** Alles, was die Bäckerei zu einer E-Mail-Adresse gespeichert hat (Auskunft nach Art. 15). */
export async function kundendatenAuskunft(db: Firestore, anrufer: { uid: string }, roh: unknown): Promise<KundendatenErgebnis> {
  const t = await treffer(db, anrufer, roh)
  if ('grund' in t) return { ok: false, grund: t.grund ?? 'eingabe-ungueltig' }
  return {
    ok: true,
    bestellungen: t.bestellungen.map((x) => ({ id: x.id, ...auskunft(x.data()) })),
    abos: t.abos.map((x) => ({ id: x.id, ...auskunft(x.data()) })),
    // Ohne die Preisliste: Die ist kein Personendatum, und wer nur „bestellungen“ darf, soll sie nicht sehen.
    firmen: t.firmen.map((x) => { const { preise: _p, ...rest } = auskunft(x.data()); return { id: x.id, ...rest } }),
  }
}

/**
 * Löscht die Personendaten zu einer E-Mail-Adresse (Art. 17): Name, E-Mail, Telefon, Adresse und
 * Lieferhinweis werden geleert, die Bestellungen selbst bleiben für die Auswertung (Mengen, Beträge).
 * Solange noch etwas offen ist – eine Bestellung ab heute, ein laufendes oder pausiertes Abo –, geht
 * das nicht: Sonst wüsste die Bäckerei nicht mehr, wohin sie liefern soll. Erst stornieren bzw. kündigen.
 * Dasselbe gilt für eine Firma mit dieser Adresse: Die löscht die Bäckerei zuerst unter „Firmen“.
 */
export async function loescheKundendaten(db: Firestore, anrufer: { uid: string }, roh: unknown, jetzt = new Date()): Promise<KundendatenLoeschErgebnis> {
  const t = await treffer(db, anrufer, roh)
  if ('grund' in t) return { ok: false, grund: t.grund ?? 'eingabe-ungueltig' }
  const heute = tagSchluessel(wandzeit(jetzt))
  const offen = t.bestellungen.some((x) => {
    const d = x.data()
    return d.status !== 'storniert' && d.status !== 'geliefert' && String(d.liefertag) >= heute
  }) || t.abos.some((x) => ['aktiv', 'pausiert'].includes(String(x.data().status))) || t.firmen.length > 0
  if (offen) return { ok: false, grund: 'noch-offen' }

  const leer = {
    kunde: { name: '', email: '', telefon: '' },
    adresse: { strasse: '', hausnummer: '', stock: '', plz: '' },
    hinweis: '',
    anonymisiertAm: jetzt,
  }
  const alle = [...t.bestellungen, ...t.abos]
  for (let i = 0; i < alle.length; i += 400) {
    const batch = db.batch()
    // Unbestätigte Abos (Double-Opt-In) sind nie gestartet: Die gehen ganz.
    alle.slice(i, i + 400).forEach((x) => (x.data().status === 'unbestaetigt' ? batch.delete(x.ref) : batch.update(x.ref, x.data().firmaId ? { ...leer, firmaName: '', firmaOrtName: '', lieferhinweis: '' } : leer)))
    await batch.commit()
  }
  return { ok: true, bestellungen: t.bestellungen.length, abos: t.abos.length }
}
