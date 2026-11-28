import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, collection, getDocs, setDoc, deleteDoc } from 'firebase/firestore'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'

// Läuft nur gegen den Firestore-Emulator: npm run test:regeln
let env: RulesTestEnvironment

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-semmelpost',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  })
})

afterAll(async () => { await env?.cleanup() })

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'subdomains/kornblume'), { baeckereiId: 'b1' })
    await setDoc(doc(db, 'baeckereiSeiten/b1'), { name: 'Backstube Kornblume' })
    await setDoc(doc(db, 'baeckereien/b1'), { name: 'Backstube Kornblume', intern: true })
  })
})

describe('subdomains', () => {
  it('jede:r darf eine Adresse einzeln nachschlagen', async () => {
    await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'subdomains/kornblume')))
  })
  it('niemand darf alle Adressen auflisten', async () => {
    await assertFails(getDocs(collection(env.unauthenticatedContext().firestore(), 'subdomains')))
    await assertFails(getDocs(collection(env.authenticatedContext('u1').firestore(), 'subdomains')))
  })
  it('niemand darf eine Adresse vom Browser aus anlegen, übernehmen oder löschen', async () => {
    const db = env.authenticatedContext('u1', { email_verified: true }).firestore()
    await assertFails(setDoc(doc(db, 'subdomains/neu'), { baeckereiId: 'b2' }))
    await assertFails(setDoc(doc(db, 'subdomains/kornblume'), { baeckereiId: 'b2' }))
    await assertFails(deleteDoc(doc(db, 'subdomains/kornblume')))
  })
})

describe('baeckereiSeiten', () => {
  it('jede:r darf die Seite einer Bäckerei lesen', async () => {
    await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'baeckereiSeiten/b1')))
  })
  it('aber nicht alle auflisten und nicht schreiben', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertFails(getDocs(collection(db, 'baeckereiSeiten')))
    await assertFails(setDoc(doc(db, 'baeckereiSeiten/b1'), { name: 'Übernommen' }))
  })
})

describe('alles andere', () => {
  it('ist zu', async () => {
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'baeckereien/b1')))
    await assertFails(getDoc(doc(env.authenticatedContext('u1').firestore(), 'baeckereien/b1')))
    await assertFails(setDoc(doc(env.authenticatedContext('u1').firestore(), 'bestellungen/x'), { a: 1 }))
  })
})
