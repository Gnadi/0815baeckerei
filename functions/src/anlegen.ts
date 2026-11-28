import type { Firestore } from 'firebase-admin/firestore'
import { pruefeNeueBaeckerei, STANDARD_EINSTELLUNGEN, type Ablehnung } from '../../src/shared/neueBaeckerei'

// Eine Bäckerei samt Adresse anlegen. Nichts hier importiert firebase-admin zur Laufzeit:
// Die Firestore-Instanz kommt als Parameter, damit die Tests (tests/emulator/) sie mit
// ihrer eigenen Kopie gegen den Emulator ausführen können.

export const BAECKEREIEN = 'baeckereien'
export const SUBDOMAINS = 'subdomains'
/** `konten/{uid}`: zu welcher Bäckerei ein Konto gehört. Nur hier geschrieben. */
export const KONTEN = 'konten'

export type AnlegenErgebnis =
  | { ok: true; baeckereiId: string; slug: string }
  | { ok: false; grund: Ablehnung | 'adresse-vergeben' | 'schon-eine-baeckerei' }

/**
 * Adresse, Bäckerei und Konto-Eintrag entstehen in einer Transaktion. Die Adresse ist die
 * Dokument-ID in `subdomains/`, also kann es sie nur einmal geben – auch wenn zwei
 * Registrierungen gleichzeitig dieselbe wollen. `konten/{uid}` hält ein Konto bei einer
 * Bäckerei; mehrere Bäckereien pro Konto sind (noch) nicht vorgesehen.
 */
export async function legeBaeckereiAn(db: Firestore, uid: string, roh: unknown, jetzt = new Date(), email = ''): Promise<AnlegenErgebnis> {
  const geprueft = pruefeNeueBaeckerei(roh)
  if (!geprueft.ok) return geprueft
  const { name, ort, slug, sprache } = geprueft.wert

  const adresse = db.collection(SUBDOMAINS).doc(slug)
  const konto = db.collection(KONTEN).doc(uid)
  const baeckerei = db.collection(BAECKEREIEN).doc()

  return db.runTransaction(async (tx): Promise<AnlegenErgebnis> => {
    const [vergeben, vorhanden] = await Promise.all([tx.get(adresse), tx.get(konto)])
    if (vergeben.exists) return { ok: false, grund: 'adresse-vergeben' }
    if (vorhanden.exists) return { ok: false, grund: 'schon-eine-baeckerei' }

    tx.set(baeckerei, {
      name,
      ort,
      slug,
      sprache,
      inhaberUid: uid,
      mitglieder: { [uid]: 'inhaber' },
      gruss: '',
      unterschrift: name,
      ueberUns: '',
      einstellungen: STANDARD_EINSTELLUNGEN,
      // Neue Bestellungen gehen anfangs an die (bestätigte) Adresse des Kontos.
      benachrichtigung: { email, bestellungen: email !== '' },
      erstelltAm: jetzt,
    })
    tx.set(adresse, { baeckereiId: baeckerei.id, vergebenAm: jetzt })
    tx.set(konto, { baeckereiId: baeckerei.id, slug, rolle: 'inhaber' })
    return { ok: true, baeckereiId: baeckerei.id, slug }
  })
}
