import { collection, firestore, getDocs, query, where } from '../config/firestore'
import { firebaseFunctions, httpsCallable, mitAppCheck } from '../config/functions'
import { bereinigeFirma, type FirmenAnsicht, type FirmenBestellEingabe, type FirmenDaten } from '../shared/firma'

// Geschäftskund:innen. Die Bäckerei liest ihre Firmen direkt (Recht „firmen“), alles Ändernde und die Seite
// der Firma selbst laufen über Functions (functions/src/firmen.ts).

export interface VerwalteteFirma extends FirmenDaten {
  id: string
  /** Seit wann der aktuelle Link gilt. */
  linkAm: Date | null
}

export async function ladeFirmen(baeckereiId: string): Promise<VerwalteteFirma[]> {
  const liste = await getDocs(query(collection(firestore(), 'firmen'), where('baeckereiId', '==', baeckereiId)))
  return liste.docs
    .map((d) => {
      const am = d.data().linkAm
      return { id: d.id, ...bereinigeFirma(d.data()), linkAm: am && typeof am.toDate === 'function' ? am.toDate() as Date : null }
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))
}

const aufruf = <E, A>(name: string) => (eingabe: E) => httpsCallable<E, A>(firebaseFunctions(), name)(eingabe).then((r) => r.data)

/** Ohne `id` wird eine Firma angelegt; dann steht ihr Link in der Antwort, und nur dort. */
export const firmaSpeichern = aufruf<{ baeckereiId: string; id?: string; firma: FirmenDaten; senden?: boolean }, { id: string; link?: string }>('firmaSpeichern')
export const firmaLinkErneuern = aufruf<{ baeckereiId: string; id: string; senden: boolean }, { id: string; link: string }>('firmaLinkErneuern')
export const firmaLoeschen = aufruf<{ baeckereiId: string; id: string }, { id: string }>('firmaLoeschen')

export const firmaAnsehen = aufruf<{ id: string; schluessel: string }, FirmenAnsicht>('firmaAnsehen')
export async function firmaBestellen(id: string, schluessel: string, bestellung: FirmenBestellEingabe) {
  await mitAppCheck()
  return aufruf<{ id: string; schluessel: string; bestellung: FirmenBestellEingabe }, { art: 'neu' | 'geaendert' | 'storniert' | 'gleich'; nummer: string }>('firmaBestellen')({ id, schluessel, bestellung })
}
