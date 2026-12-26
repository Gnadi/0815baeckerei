import { deleteApp, initializeApp, type App } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { legeBaeckereiAn } from '../../functions/src/anlegen'
import { aendereMitglied, entferneMitglied, ladeEin, nimmAn, sieheEinladung, zieheEinladungZurueck } from '../../functions/src/team'

// Team und Einladungen gegen den Firestore-Emulator (npm run test:emulator).
const PROJEKT = 'demo-semmelpost'
const URL = (slug: string) => `https://${slug}.semmelpost.test`
let app: App
let db: Firestore
let baeckereiId: string

const INHABERIN = { uid: 'inhaberin', email: 'chefin@kornblume.test', bestaetigt: true }
const HELFER = { uid: 'helfer', email: 'helfer@kornblume.test', bestaetigt: true }
const FREMD = { uid: 'fremd', email: 'fremd@beispiel.test', bestaetigt: true }

async function leeren() {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJEKT}/databases/(default)/documents`, { method: 'DELETE' })
}

beforeAll(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Nur gegen den Emulator: npm run test:emulator')
  app = initializeApp({ projectId: PROJEKT }, 'team-test')
  db = getFirestore(app)
})
afterAll(async () => { await deleteApp(app) })

beforeEach(async () => {
  await leeren()
  const e = await legeBaeckereiAn(db, INHABERIN.uid, { name: 'Backstube Kornblume', ort: 'Linz', slug: 'kornblume', sprache: 'de' }, new Date(), INHABERIN.email)
  if (!e.ok) throw new Error(e.grund)
  baeckereiId = e.baeckereiId
})

/** Lädt HELFER ein und liefert den Schlüssel aus der E-Mail. */
async function einladung(rechte: string[] = ['bestellungen'], rolle = 'mitarbeit', jetzt = new Date()) {
  const token = `schluessel-${Math.random().toString(36).slice(2)}`
  const e = await ladeEin(db, INHABERIN, { baeckereiId, email: ' Helfer@Kornblume.test ', rolle, rechte }, { url: URL, token: () => token, jetzt })
  if (!e.ok) throw new Error(e.grund)
  return token
}
const baeckerei = async () => (await db.doc(`baeckereien/${baeckereiId}`).get()).data()!

describe('einladen und annehmen', () => {
  it('schickt eine E-Mail mit Link und macht die eingeladene Person zum Mitglied', async () => {
    const token = await einladung(['bestellungen', 'sortiment', 'quatsch'])
    const mail = (await db.collection('mail').where('to', '==', 'helfer@kornblume.test').get()).docs[0].data()
    expect(mail.message.subject).toBe('Einladung ins Team von Backstube Kornblume')
    expect(mail.message.text).toContain(`https://kornblume.semmelpost.test/einladung?k=${token}`)
    expect(await sieheEinladung(db, token)).toMatchObject({ email: 'helfer@kornblume.test', rolle: 'mitarbeit', rechte: ['bestellungen', 'sortiment'] })

    expect(await nimmAn(db, HELFER, token)).toEqual({ ok: true, slug: 'kornblume' })
    const b = await baeckerei()
    expect(b.mitglieder.helfer).toBe('mitarbeit')
    expect(b.rechte.helfer).toEqual(['bestellungen', 'sortiment'])
    expect((await db.doc(`baeckereien/${baeckereiId}/team/helfer`).get()).data()).toMatchObject({ email: 'helfer@kornblume.test', rolle: 'mitarbeit' })
    expect((await db.doc('konten/helfer').get()).data()?.baeckereien[baeckereiId]).toEqual({ slug: 'kornblume', rolle: 'mitarbeit' })
  })

  it('nur Inhaber:innen laden ein', async () => {
    expect(await ladeEin(db, FREMD, { baeckereiId, email: 'x@y.at', rolle: 'mitarbeit', rechte: [] }, { url: URL })).toEqual({ ok: false, grund: 'nicht-erlaubt' })
    await nimmAn(db, HELFER, await einladung(['bestellungen', 'sortiment', 'lieferung', 'stammdaten', 'auftritt']))
    expect(await ladeEin(db, HELFER, { baeckereiId, email: 'x@y.at', rolle: 'mitarbeit', rechte: [] }, { url: URL })).toEqual({ ok: false, grund: 'nicht-erlaubt' })
  })

  it('nur mit der eingeladenen, bestätigten E-Mail', async () => {
    const token = await einladung()
    expect(await nimmAn(db, FREMD, token)).toEqual({ ok: false, grund: 'falsche-email' })
    expect(await nimmAn(db, { ...HELFER, bestaetigt: false }, token)).toEqual({ ok: false, grund: 'email-nicht-bestaetigt' })
    expect(await nimmAn(db, { ...HELFER, email: 'HELFER@kornblume.test' }, token)).toMatchObject({ ok: true })
  })

  it('einmal einlösbar – auch wenn zwei gleichzeitig wollen', async () => {
    const token = await einladung()
    const zwei = await Promise.all([nimmAn(db, HELFER, token), nimmAn(db, HELFER, token)])
    expect(zwei.filter((e) => e.ok)).toHaveLength(1)
    expect(await nimmAn(db, HELFER, token)).toEqual({ ok: false, grund: 'einladung-ungueltig' })
    expect(await sieheEinladung(db, token)).toBeNull()
  })

  it('abgelaufen, zurückgezogen oder unbekannt geht nicht', async () => {
    const alt = await einladung(['bestellungen'], 'mitarbeit', new Date(Date.now() - 8 * 86_400_000))
    expect(await nimmAn(db, HELFER, alt)).toEqual({ ok: false, grund: 'einladung-ungueltig' })
    const token = await einladung()
    const { createHash } = await import('node:crypto')
    const id = createHash('sha256').update(token).digest('hex')
    expect(await zieheEinladungZurueck(db, HELFER, { baeckereiId, id })).toEqual({ ok: false, grund: 'nicht-erlaubt' })
    expect(await zieheEinladungZurueck(db, INHABERIN, { baeckereiId, id })).toEqual({ ok: true })
    expect(await nimmAn(db, HELFER, token)).toEqual({ ok: false, grund: 'einladung-ungueltig' })
    expect(await nimmAn(db, HELFER, 'gibtsnicht')).toEqual({ ok: false, grund: 'einladung-ungueltig' })
  })

  it('wer schon im Team ist, wird nicht noch einmal eingeladen', async () => {
    await nimmAn(db, HELFER, await einladung())
    expect(await ladeEin(db, INHABERIN, { baeckereiId, email: HELFER.email, rolle: 'mitarbeit', rechte: [] }, { url: URL })).toEqual({ ok: false, grund: 'schon-im-team' })
  })
})

describe('Rollen ändern und entfernen', () => {
  beforeEach(async () => { await nimmAn(db, HELFER, await einladung()) })

  it('Rechte ändern; zur Inhaberin machen und wieder zurück', async () => {
    expect(await aendereMitglied(db, INHABERIN, { baeckereiId, uid: 'helfer', rolle: 'mitarbeit', rechte: ['lieferung'] })).toEqual({ ok: true })
    expect((await baeckerei()).rechte.helfer).toEqual(['lieferung'])
    expect(await aendereMitglied(db, INHABERIN, { baeckereiId, uid: 'helfer', rolle: 'inhaber', rechte: [] })).toEqual({ ok: true })
    expect((await baeckerei()).rechte).not.toHaveProperty('helfer')
    expect((await db.doc('konten/helfer').get()).data()?.baeckereien[baeckereiId].rolle).toBe('inhaber')
    expect(await aendereMitglied(db, HELFER, { baeckereiId, uid: 'inhaberin', rolle: 'mitarbeit', rechte: [] })).toEqual({ ok: true })
    expect(await aendereMitglied(db, HELFER, { baeckereiId, uid: 'helfer', rolle: 'mitarbeit', rechte: [] })).toEqual({ ok: false, grund: 'letzte-inhaberin' })
  })

  it('wer herabgestuft wird, kann sich nicht über eine offene Einladung zurückholen', async () => {
    expect(await aendereMitglied(db, INHABERIN, { baeckereiId, uid: 'helfer', rolle: 'inhaber', rechte: [] })).toEqual({ ok: true })
    // Die neue Inhaberin lädt eine zweite eigene Adresse als Inhaberin ein …
    const zweite = await ladeEin(db, HELFER, { baeckereiId, email: 'zweite@kornblume.test', rolle: 'inhaber', rechte: [] }, { url: URL, token: () => 'zweite-adresse' })
    expect(zweite.ok).toBe(true)
    // … wird herabgestuft, und die Einladung gilt nicht mehr.
    expect(await aendereMitglied(db, INHABERIN, { baeckereiId, uid: 'helfer', rolle: 'mitarbeit', rechte: ['bestellungen'] })).toEqual({ ok: true })
    expect(await sieheEinladung(db, 'zweite-adresse')).toBeNull()
  })

  it('ein Recht dazubekommen lässt offene Einladungen stehen', async () => {
    const offen = await ladeEin(db, INHABERIN, { baeckereiId, email: 'neu@kornblume.test', rolle: 'mitarbeit', rechte: [] }, { url: URL, token: () => 'bleibt-offen' })
    expect(offen.ok).toBe(true)
    expect(await aendereMitglied(db, INHABERIN, { baeckereiId, uid: 'helfer', rolle: 'mitarbeit', rechte: ['bestellungen', 'lieferung'] })).toEqual({ ok: true })
    expect(await sieheEinladung(db, 'bleibt-offen')).not.toBeNull()
  })

  it('Mitarbeit ändert keine Rollen', async () => {
    expect(await aendereMitglied(db, HELFER, { baeckereiId, uid: 'helfer', rolle: 'inhaber', rechte: [] })).toEqual({ ok: false, grund: 'nicht-erlaubt' })
  })

  it('entfernen nimmt den Zugriff und macht offene Einladungen ungültig', async () => {
    const offen = await ladeEin(db, INHABERIN, { baeckereiId, email: 'neu@kornblume.test', rolle: 'mitarbeit', rechte: [] }, { url: URL, token: () => 'offener-schluessel' })
    expect(offen.ok).toBe(true)
    expect(await entferneMitglied(db, INHABERIN, { baeckereiId, uid: 'helfer' })).toEqual({ ok: true })
    const b = await baeckerei()
    expect(b.mitglieder).not.toHaveProperty('helfer')
    expect((await db.doc(`baeckereien/${baeckereiId}/team/helfer`).get()).exists).toBe(false)
    expect((await db.doc('konten/helfer').get()).data()?.baeckereien).toEqual({})
    expect(await sieheEinladung(db, 'offener-schluessel')).toBeNull()
  })

  it('geht die Benachrichtigung an das entfernte Mitglied, geht sie wieder an die Inhaberin', async () => {
    await db.doc(`baeckereien/${baeckereiId}`).update({ benachrichtigung: { email: 'helfer@kornblume.test', bestellungen: true } })
    expect(await entferneMitglied(db, INHABERIN, { baeckereiId, uid: 'helfer' })).toEqual({ ok: true })
    expect((await baeckerei()).benachrichtigung).toEqual({ email: 'chefin@kornblume.test', bestellungen: true })
  })

  it('ebenso, wenn es das Recht „bestellungen“ verliert – eine andere Adresse bleibt', async () => {
    await db.doc(`baeckereien/${baeckereiId}`).update({ benachrichtigung: { email: 'HELFER@kornblume.test', bestellungen: true } })
    expect(await aendereMitglied(db, INHABERIN, { baeckereiId, uid: 'helfer', rolle: 'mitarbeit', rechte: ['bestellungen', 'lieferung'] })).toEqual({ ok: true })
    expect((await baeckerei()).benachrichtigung.email).toBe('HELFER@kornblume.test')
    expect(await aendereMitglied(db, INHABERIN, { baeckereiId, uid: 'helfer', rolle: 'mitarbeit', rechte: ['lieferung'] })).toEqual({ ok: true })
    expect((await baeckerei()).benachrichtigung).toEqual({ email: 'chefin@kornblume.test', bestellungen: true })

    await db.doc(`baeckereien/${baeckereiId}`).update({ benachrichtigung: { email: 'laden@kornblume.test', bestellungen: true } })
    expect(await entferneMitglied(db, INHABERIN, { baeckereiId, uid: 'helfer' })).toEqual({ ok: true })
    expect((await baeckerei()).benachrichtigung.email).toBe('laden@kornblume.test')
  })

  it('selbst gehen darf jede:r, die letzte Inhaberin nicht', async () => {
    expect(await entferneMitglied(db, HELFER, { baeckereiId, uid: 'helfer' })).toEqual({ ok: true })
    expect(await entferneMitglied(db, INHABERIN, { baeckereiId, uid: 'inhaberin' })).toEqual({ ok: false, grund: 'letzte-inhaberin' })
    expect(await entferneMitglied(db, FREMD, { baeckereiId, uid: 'inhaberin' })).toEqual({ ok: false, grund: 'nicht-erlaubt' })
  })
})
