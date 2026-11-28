import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'

// Läuft nur gegen den Firestore-Emulator: npm run test:emulator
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
    await setDoc(doc(db, 'baeckereien/b1'), {
      name: 'Backstube Kornblume', ort: 'Linz', slug: 'kornblume', sprache: 'de', gruss: '', unterschrift: 'Kornblume', ueberUns: '',
      inhaberUid: 'inhaber', mitglieder: { inhaber: 'inhaber' }, einstellungen: { kapazitaet: 30 },
    })
    await setDoc(doc(db, 'konten/inhaber'), { baeckereiId: 'b1', slug: 'kornblume', rolle: 'inhaber' })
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

describe('baeckereien', () => {
  const inhaber = () => env.authenticatedContext('inhaber', { email_verified: true }).firestore()
  const fremd = () => env.authenticatedContext('fremd', { email_verified: true }).firestore()

  it('Mitglieder lesen ihre Bäckerei, sonst niemand', async () => {
    await assertSucceeds(getDoc(doc(inhaber(), 'baeckereien/b1')))
    await assertFails(getDoc(doc(fremd(), 'baeckereien/b1')))
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'baeckereien/b1')))
    await assertFails(getDocs(collection(inhaber(), 'baeckereien')))
  })
  it('Mitglieder ändern die Stammdaten', async () => {
    await assertSucceeds(updateDoc(doc(inhaber(), 'baeckereien/b1'), { gruss: 'Neu: Kipferl!', ueberUns: 'Seit 1950.', sprache: 'en', name: 'Kornblume' }))
  })
  it('aber nicht zu lang, zu kurz oder mit falscher Sprache', async () => {
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { name: 'K' }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { gruss: 'x'.repeat(501) }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { sprache: 'fr' }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { ueberUns: 42 }))
  })
  it('Mitglieder, Adresse, Inhaber:in und Einstellungen ändert der Browser nicht', async () => {
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { mitglieder: { inhaber: 'inhaber', fremd: 'inhaber' } }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { slug: 'andere' }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { inhaberUid: 'fremd' }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { einstellungen: { kapazitaet: 9999 } }))
  })
  it('Fremde ändern nichts', async () => {
    await assertFails(updateDoc(doc(fremd(), 'baeckereien/b1'), { gruss: 'Übernommen' }))
  })
  it('anlegen und löschen nur über die Function', async () => {
    await assertFails(setDoc(doc(fremd(), 'baeckereien/b2'), { name: 'Neu', mitglieder: { fremd: 'inhaber' } }))
    await assertFails(deleteDoc(doc(inhaber(), 'baeckereien/b1')))
  })
  it('Sortiment ist bis Phase 2 zu', async () => {
    await assertFails(setDoc(doc(inhaber(), 'baeckereien/b1/produkte/p1'), { name: 'Semmel' }))
  })
})

describe('konten', () => {
  it('jede:r liest nur den eigenen Eintrag und schreibt keinen', async () => {
    const inhaber = env.authenticatedContext('inhaber').firestore()
    await assertSucceeds(getDoc(doc(inhaber, 'konten/inhaber')))
    await assertFails(getDoc(doc(env.authenticatedContext('fremd').firestore(), 'konten/inhaber')))
    await assertFails(setDoc(doc(env.authenticatedContext('fremd').firestore(), 'konten/fremd'), { baeckereiId: 'b1' }))
    await assertFails(getDocs(collection(inhaber, 'konten')))
  })
})

describe('alles andere', () => {
  it('ist zu', async () => {
    await assertFails(setDoc(doc(env.authenticatedContext('u1').firestore(), 'bestellungen/x'), { a: 1 }))
    await assertFails(getDoc(doc(env.authenticatedContext('u1').firestore(), 'irgendwas/x')))
  })
})
