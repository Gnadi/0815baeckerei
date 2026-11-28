import type { DocumentData, Firestore } from 'firebase-admin/firestore'
import { BAECKEREIEN } from './anlegen'

export const SEITEN = 'baeckereiSeiten'

// Nur diese Felder einer Bäckerei sind öffentlich. Mitglieder, Inhaber:in und alles, was
// später dazukommt, bleiben drinnen, bis es hier ausdrücklich steht.
const OEFFENTLICH = ['name', 'ort', 'slug', 'sprache', 'gruss', 'unterschrift', 'ueberUns', 'einstellungen'] as const
const PRODUKT_FELDER = ['name', 'notiz', 'preis', 'form', 'kontingent', 'allergene'] as const

const auswahl = (d: DocumentData, felder: readonly string[]) =>
  Object.fromEntries(felder.filter((f) => d[f] !== undefined).map((f) => [f, d[f]]))

export function seiteAus(baeckerei: DocumentData, produkte: { id: string; daten: DocumentData }[]) {
  return {
    ...auswahl(baeckerei, OEFFENTLICH),
    produkte: produkte
      .filter((p) => p.daten.aktiv !== false)
      .map((p) => ({ id: p.id, ...auswahl(p.daten, PRODUKT_FELDER) })),
  }
}

/**
 * Bringt `baeckereiSeiten/{id}` auf den Stand der Bäckerei. Trigger werden wiederholt und
 * nicht in Reihenfolge zugestellt; deshalb wird nichts aus dem Ereignis übernommen, sondern
 * alles in der Transaktion frisch gelesen. Ein veraltetes Ereignis schreibt so nie einen
 * alten Stand, und eine gelöschte Bäckerei verliert auch ihre Seite.
 */
export async function spiegeleSeite(db: Firestore, id: string): Promise<'gespiegelt' | 'entfernt'> {
  const quelle = db.collection(BAECKEREIEN).doc(id)
  const ziel = db.collection(SEITEN).doc(id)
  return db.runTransaction(async (tx) => {
    const baeckerei = await tx.get(quelle)
    if (!baeckerei.exists) {
      tx.delete(ziel)
      return 'entfernt'
    }
    const produkte = await tx.get(quelle.collection('produkte').orderBy('reihenfolge'))
    tx.set(ziel, seiteAus(baeckerei.data() ?? {}, produkte.docs.map((d) => ({ id: d.id, daten: d.data() }))))
    return 'gespiegelt'
  })
}
