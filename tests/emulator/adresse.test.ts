import { deleteApp, initializeApp, type App } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { aendereAdresse, raeumeWeiterleitungenAuf } from '../../functions/src/adresse'
import { legeBaeckereiAn } from '../../functions/src/anlegen'
import { aendereAbo } from '../../functions/src/abo'
import { spiegeleSeite } from '../../functions/src/spiegel'
import { nimmAn, ladeEin } from '../../functions/src/team'

// Adresse ändern mit Weiterleitung gegen den Firestore-Emulator (npm run test:emulator).
const PROJEKT = 'demo-semmelpost'
const URL = (slug: string) => `https://${slug}.semmelpost.test`
const TAG = 86_400_000
let app: App
let db: Firestore
let id: string

const INHABERIN = { uid: 'inhaberin', email: 'chefin@kornblume.test', bestaetigt: true }
const HELFER = { uid: 'helfer', email: 'helfer@kornblume.test', bestaetigt: true }

beforeAll(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Nur gegen den Emulator: npm run test:emulator')
  app = initializeApp({ projectId: PROJEKT }, 'adresse-test')
  db = getFirestore(app)
})
afterAll(async () => { await deleteApp(app) })

beforeEach(async () => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJEKT}/databases/(default)/documents`, { method: 'DELETE' })
  const e = await legeBaeckereiAn(db, INHABERIN.uid, { name: 'Backstube Kornblume', ort: 'Linz', slug: 'kornblume', sprache: 'de' }, new Date(), INHABERIN.email)
  if (!e.ok) throw new Error(e.grund)
  id = e.baeckereiId
  await spiegeleSeite(db, id)
  const token = 'einladung'
  await ladeEin(db, INHABERIN, { baeckereiId: id, email: HELFER.email, rolle: 'mitarbeit', rechte: ['bestellungen', 'stammdaten'] }, { url: URL, token: () => token })
  await nimmAn(db, HELFER, token)
})

const adresse = async (slug: string) => (await db.doc(`subdomains/${slug}`).get()).data()

describe('Adresse ändern', () => {
  it('belegt die neue Adresse, leitet die alte zwölf Monate weiter und ändert alle Stellen', async () => {
    const jetzt = new Date('2026-11-28T10:00:00Z')
    expect(await aendereAdresse(db, INHABERIN, { baeckereiId: id, slug: ' Kornblume-Linz ' }, jetzt)).toEqual({ ok: true, slug: 'kornblume-linz' })
    expect(await adresse('kornblume-linz')).toMatchObject({ baeckereiId: id })
    const alt = await adresse('kornblume')
    expect(alt).toMatchObject({ baeckereiId: id, weiterleitung: 'kornblume-linz' })
    expect(alt?.bis.toDate().getTime()).toBe(jetzt.getTime() + 365 * TAG)
    expect((await db.doc(`baeckereien/${id}`).get()).data()?.slug).toBe('kornblume-linz')
    expect((await db.doc(`baeckereiSeiten/${id}`).get()).data()?.slug).toBe('kornblume-linz')
    for (const uid of ['inhaberin', 'helfer']) {
      expect((await db.doc(`konten/${uid}`).get()).data()?.baeckereien[id].slug).toBe('kornblume-linz')
    }
  })

  it('nur Inhaber:innen, auch nicht Mitarbeit mit Stammdaten-Recht', async () => {
    expect(await aendereAdresse(db, HELFER, { baeckereiId: id, slug: 'neu' })).toEqual({ ok: false, grund: 'nicht-erlaubt' })
    expect(await aendereAdresse(db, { uid: 'fremd' }, { baeckereiId: id, slug: 'neu' })).toEqual({ ok: false, grund: 'nicht-erlaubt' })
  })

  it('prüft die Adresse wie beim Anlegen', async () => {
    expect(await aendereAdresse(db, INHABERIN, { baeckereiId: id, slug: '-x' })).toEqual({ ok: false, grund: 'adresse-ungueltig' })
    expect(await aendereAdresse(db, INHABERIN, { baeckereiId: id, slug: 'login' })).toEqual({ ok: false, grund: 'adresse-reserviert' })
    expect(await aendereAdresse(db, INHABERIN, { baeckereiId: id, slug: 'kornblume' })).toEqual({ ok: false, grund: 'gleiche-adresse' })
    await legeBaeckereiAn(db, 'andere', { name: 'Huber', ort: 'Wels', slug: 'huber', sprache: 'de' })
    expect(await aendereAdresse(db, INHABERIN, { baeckereiId: id, slug: 'huber' })).toEqual({ ok: false, grund: 'adresse-vergeben' })
  })

  it('die alte Adresse bleibt für andere belegt, die eigene kann man zurückholen', async () => {
    await aendereAdresse(db, INHABERIN, { baeckereiId: id, slug: 'kornblume-linz' })
    expect(await legeBaeckereiAn(db, 'andere', { name: 'Kornblume', ort: 'Wels', slug: 'kornblume', sprache: 'de' })).toEqual({ ok: false, grund: 'adresse-vergeben' })
    expect(await aendereAdresse(db, INHABERIN, { baeckereiId: id, slug: 'kornblume' })).toEqual({ ok: true, slug: 'kornblume' })
    expect(await adresse('kornblume')).toEqual({ baeckereiId: id, vergebenAm: expect.anything() })
    expect(await adresse('kornblume-linz')).toMatchObject({ weiterleitung: 'kornblume' })
  })

  it('frühere Adressen zeigen immer direkt auf die neueste', async () => {
    await aendereAdresse(db, INHABERIN, { baeckereiId: id, slug: 'zwei' })
    await aendereAdresse(db, INHABERIN, { baeckereiId: id, slug: 'drei' })
    expect(await adresse('kornblume')).toMatchObject({ weiterleitung: 'drei' })
    expect(await adresse('zwei')).toMatchObject({ weiterleitung: 'drei' })
  })

  it('höchstens dreimal in zwölf Monaten', async () => {
    const t0 = new Date('2026-01-10T10:00:00Z')
    for (const [i, slug] of ['a1', 'a2', 'a3'].entries()) {
      expect(await aendereAdresse(db, INHABERIN, { baeckereiId: id, slug }, new Date(t0.getTime() + i * TAG))).toMatchObject({ ok: true })
    }
    expect(await aendereAdresse(db, INHABERIN, { baeckereiId: id, slug: 'a4' }, new Date(t0.getTime() + 100 * TAG))).toEqual({ ok: false, grund: 'zu-oft' })
    expect(await aendereAdresse(db, INHABERIN, { baeckereiId: id, slug: 'a4' }, new Date(t0.getTime() + 366 * TAG))).toMatchObject({ ok: true })
  })

  it('abgelaufene Weiterleitungen werden frei, die aktuelle Adresse nie', async () => {
    const jetzt = new Date('2026-11-28T10:00:00Z')
    await aendereAdresse(db, INHABERIN, { baeckereiId: id, slug: 'kornblume-linz' }, jetzt)
    expect(await raeumeWeiterleitungenAuf(db, new Date(jetzt.getTime() + 364 * TAG))).toBe(0)
    expect(await raeumeWeiterleitungenAuf(db, new Date(jetzt.getTime() + 366 * TAG))).toBe(1)
    expect(await adresse('kornblume')).toBeUndefined()
    expect(await adresse('kornblume-linz')).toBeDefined()
  })

  it('Abo-Links nennen nach dem Wechsel die neue Adresse', async () => {
    const { createHash } = await import('node:crypto')
    await db.doc('abos/abo1').set({
      baeckereiId: id, slug: 'kornblume', status: 'aktiv', wochentag: 6, baeckereiName: 'Backstube Kornblume', sprache: 'de',
      kunde: { name: 'Anna', email: 'anna@beispiel.at' }, zugangHashes: [createHash('sha256').update('alt').digest('hex')],
    })
    await aendereAdresse(db, INHABERIN, { baeckereiId: id, slug: 'kornblume-linz' })
    expect(await aendereAbo(db, 'abo1', 'alt', { art: 'fortsetzen' }, { url: URL, token: () => 'neu' })).toEqual({ ok: true })
    const mail = (await db.collection('mail').where('to', '==', 'anna@beispiel.at').get()).docs[0].data()
    expect(mail.message.text).toContain('https://kornblume-linz.semmelpost.test/abo/abo1?k=neu')
  })
})
