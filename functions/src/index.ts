import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { onDocumentWritten } from 'firebase-functions/firestore'
import { HttpsError, onCall } from 'firebase-functions/https'
import { setGlobalOptions } from 'firebase-functions/options'
import { legeBaeckereiAn } from './anlegen'
import { spiegeleSeite } from './spiegel'

// Alle Functions in Frankfurt, nahe bei den Bäckereien. Die Firestore-Trigger müssen in der
// Region der Datenbank laufen: Liegt sie woanders (z. B. eur3), ist das hier anzupassen.
setGlobalOptions({ region: 'europe-west3', maxInstances: 10 })

initializeApp()
const db = getFirestore()

/**
 * Legt eine Bäckerei mit Adresse an. Nur mit bestätigter E-Mail-Adresse: Über sie läuft das
 * Zurücksetzen des Passworts, und ohne Bestätigung könnte man eine Adresse mit einer fremden
 * oder erfundenen E-Mail belegen.
 */
export const baeckereiAnlegen = onCall(async (anfrage) => {
  if (!anfrage.auth) throw new HttpsError('unauthenticated', 'nicht-angemeldet')
  if (anfrage.auth.token.email_verified !== true) throw new HttpsError('failed-precondition', 'email-nicht-bestaetigt')
  const ergebnis = await legeBaeckereiAn(db, anfrage.auth.uid, anfrage.data)
  if (!ergebnis.ok) {
    const code = ergebnis.grund === 'adresse-vergeben' || ergebnis.grund === 'schon-eine-baeckerei' ? 'already-exists' : 'invalid-argument'
    throw new HttpsError(code, ergebnis.grund)
  }
  return { baeckereiId: ergebnis.baeckereiId, slug: ergebnis.slug }
})

export const seiteSpiegeln = onDocumentWritten('baeckereien/{id}', async (ereignis) => {
  await spiegeleSeite(db, ereignis.params.id)
})

export const seiteSpiegelnProdukt = onDocumentWritten('baeckereien/{id}/produkte/{produktId}', async (ereignis) => {
  await spiegeleSeite(db, ereignis.params.id)
})
