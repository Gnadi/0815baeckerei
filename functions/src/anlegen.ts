import type { Firestore } from 'firebase-admin/firestore'
import { pruefeNeueBaeckerei, STANDARD_EINSTELLUNGEN, type Ablehnung } from '../../src/shared/neueBaeckerei'
import { kontoBaeckereien } from '../../src/shared/rechte'
import { RECHTSTEXTE_VERSION } from '../../src/shared/recht'

// Eine Bäckerei samt Adresse anlegen. Nichts hier importiert firebase-admin zur Laufzeit:
// Die Firestore-Instanz kommt als Parameter, damit die Tests (tests/emulator/) sie mit
// ihrer eigenen Kopie gegen den Emulator ausführen können.

export const BAECKEREIEN = 'baeckereien'
export const SUBDOMAINS = 'subdomains'
/** `konten/{uid}`: bei welchen Bäckereien ein Konto Mitglied ist. Nur Functions schreiben es. */
export const KONTEN = 'konten'

/**
 * Eine Bäckerei-ID aus einer Anfrage: nur Zeichen, die Firestore selbst vergibt (und die Demo-ID mit Bindestrich).
 * Vor allem kein „/“ – sonst zeigte `doc(id)` auf ein Dokument in einer Untersammlung oder einer fremden Bäckerei.
 */
export const istBaeckereiId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v)

export type AnlegenErgebnis =
  | { ok: true; baeckereiId: string; slug: string }
  | { ok: false; grund: Ablehnung | 'adresse-vergeben' | 'schon-eine-baeckerei' }

/**
 * Adresse, Bäckerei und Konto-Eintrag entstehen in einer Transaktion. Die Adresse ist die
 * Dokument-ID in `subdomains/`, also kann es sie nur einmal geben – auch wenn zwei
 * Registrierungen gleichzeitig dieselbe wollen. Ein Konto gründet höchstens eine Bäckerei;
 * mitarbeiten kann es bei weiteren (Einladungen, functions/src/team.ts).
 */
export async function legeBaeckereiAn(db: Firestore, uid: string, roh: unknown, jetzt = new Date(), email = ''): Promise<AnlegenErgebnis> {
  const geprueft = pruefeNeueBaeckerei(roh)
  // Welcher Fassung von Nutzungsbedingungen und AVV zugestimmt wurde (Nachweis, Art. 28 Abs. 9 DSGVO).
  // Ob überhaupt zugestimmt wurde, prüft baeckereiAnlegen in index.ts; hier wird es nur festgehalten.
  const zustimmung = (roh as { zustimmung?: unknown } | null)?.zustimmung === RECHTSTEXTE_VERSION
    ? { version: RECHTSTEXTE_VERSION, am: jetzt, uid }
    : null
  if (!geprueft.ok) return geprueft
  const { name, ort, slug, sprache } = geprueft.wert

  const adresse = db.collection(SUBDOMAINS).doc(slug)
  const konto = db.collection(KONTEN).doc(uid)
  const baeckerei = db.collection(BAECKEREIEN).doc()

  return db.runTransaction(async (tx): Promise<AnlegenErgebnis> => {
    const [vergeben, vorhanden] = await Promise.all([tx.get(adresse), tx.get(konto)])
    if (vergeben.exists) return { ok: false, grund: 'adresse-vergeben' }
    if (Object.values(kontoBaeckereien(vorhanden.data())).some((b) => b.rolle === 'inhaber')) return { ok: false, grund: 'schon-eine-baeckerei' }

    tx.set(baeckerei, {
      name,
      ort,
      slug,
      sprache,
      inhaberUid: uid,
      mitglieder: { [uid]: 'inhaber' },
      rechte: {},
      einladungsEpoche: 0,
      gruss: '',
      unterschrift: name,
      ueberUns: '',
      einstellungen: STANDARD_EINSTELLUNGEN,
      // Neue Bestellungen gehen anfangs an die (bestätigte) Adresse des Kontos.
      benachrichtigung: { email, bestellungen: email !== '' },
      zustimmung,
      erstelltAm: jetzt,
    })
    tx.set(adresse, { baeckereiId: baeckerei.id, vergebenAm: jetzt })
    tx.set(konto, { baeckereien: { ...kontoBaeckereien(vorhanden.data()), [baeckerei.id]: { slug, rolle: 'inhaber' } } })
    tx.set(baeckerei.collection('team').doc(uid), { email, rolle: 'inhaber', rechte: [], seit: jetzt })
    return { ok: true, baeckereiId: baeckerei.id, slug }
  })
}
