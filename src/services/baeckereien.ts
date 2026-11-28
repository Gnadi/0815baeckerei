import { doc, firestore, getDoc } from '../config/firestore'
import type { BaeckereiSeite } from '../shared/typen'
import { pruefeSeite } from './pruefeSeite'

/**
 * Die öffentliche Seite einer Bäckerei zu ihrer Adresse. Zwei Einzelabrufe, keine Liste:
 * `subdomains/{slug}` nennt die Bäckerei, `baeckereiSeiten/{id}` ist ihr öffentlicher Teil.
 * Die Regeln erlauben beides nur per ID, damit niemand alle Bäckereien auflisten kann.
 *
 * @returns null, wenn es die Adresse oder die Seite nicht gibt
 */
export async function ladeBaeckereiSeite(slug: string): Promise<BaeckereiSeite | null> {
  const db = firestore()
  const adresse = await getDoc(doc(db, 'subdomains', slug))
  const id = adresse.exists() ? adresse.data().baeckereiId : null
  if (typeof id !== 'string') return null
  const seite = await getDoc(doc(db, 'baeckereiSeiten', id))
  if (!seite.exists()) return null
  return pruefeSeite(id, slug, seite.data())
}
