import { deleteApp, initializeApp, type App } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { raeumeAuf } from '../../functions/src/aufraeumen'

// Löschfristen gegen den Firestore-Emulator (npm run test:emulator).
const PROJEKT = 'demo-semmelpost'
let app: App
let db: Firestore
const JETZT = new Date('2026-11-29T10:00:00Z')

beforeAll(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Nur gegen den Emulator: npm run test:emulator')
  app = initializeApp({ projectId: PROJEKT }, 'aufraeumen-test')
  db = getFirestore(app)
})
afterAll(async () => { await deleteApp(app) })
beforeEach(async () => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJEKT}/databases/(default)/documents`, { method: 'DELETE' })
})

const da = async (pfad: string) => (await db.doc(pfad).get()).exists

describe('Löschfristen', () => {
  it('löscht Bestellungen 13 Monate nach dem Liefertag, neuere bleiben', async () => {
    await db.doc('bestellungen/alt').set({ liefertag: '2025-10-28', kunde: { name: 'Alt' } })
    await db.doc('bestellungen/grenze').set({ liefertag: '2025-10-29', kunde: { name: 'Grenze' } })
    await db.doc('bestellungen/neu').set({ liefertag: '2026-11-30', kunde: { name: 'Neu' } })
    expect(await raeumeAuf(db, JETZT)).toMatchObject({ bestellungen: 1 })
    expect([await da('bestellungen/alt'), await da('bestellungen/grenze'), await da('bestellungen/neu')]).toEqual([false, true, true])
  })

  it('löscht gekündigte Abos nach drei Monaten, laufende nie', async () => {
    await db.doc('abos/gekuendigt').set({ status: 'gekuendigt', gekuendigtAm: new Date('2026-08-01T00:00:00Z') })
    await db.doc('abos/frisch').set({ status: 'gekuendigt', gekuendigtAm: new Date('2026-11-01T00:00:00Z') })
    await db.doc('abos/laeuft').set({ status: 'aktiv' })
    expect(await raeumeAuf(db, JETZT)).toMatchObject({ abos: 1 })
    expect([await da('abos/gekuendigt'), await da('abos/frisch'), await da('abos/laeuft')]).toEqual([false, true, true])
  })

  it('löscht Einladungen 30 Tage nach Ablauf', async () => {
    await db.doc('einladungen/alt').set({ email: 'a@b.at', ablauf: new Date('2026-10-01T00:00:00Z') })
    await db.doc('einladungen/offen').set({ email: 'c@d.at', ablauf: new Date('2026-12-01T00:00:00Z') })
    expect(await raeumeAuf(db, JETZT)).toMatchObject({ einladungen: 1 })
    expect([await da('einladungen/alt'), await da('einladungen/offen')]).toEqual([false, true])
  })

  it('löscht verschickte E-Mails nach 30 Tagen, unverschickte erst, wenn sie 30 Tage liegen', async () => {
    await db.doc('mail/alt').set({ to: 'a@b.at', delivery: { state: 'SUCCESS', endTime: new Date('2026-10-01T00:00:00Z') } })
    await db.doc('mail/frisch').set({ to: 'a@b.at', delivery: { state: 'SUCCESS', endTime: new Date('2026-11-20T00:00:00Z') } })
    await db.doc('mail/offen').set({ to: 'a@b.at', erstelltAm: new Date('2026-11-20T00:00:00Z') })
    await db.doc('mail/vergessen').set({ to: 'a@b.at', erstelltAm: new Date('2026-10-01T00:00:00Z') })
    expect(await raeumeAuf(db, JETZT)).toMatchObject({ mails: 1, liegengeblieben: 1 })
    expect([await da('mail/alt'), await da('mail/frisch'), await da('mail/offen'), await da('mail/vergessen')]).toEqual([false, true, true, false])
  })

  it('Fristen sind einstellbar', async () => {
    await db.doc('bestellungen/b').set({ liefertag: '2026-10-01' })
    expect(await raeumeAuf(db, JETZT, { bestellungenMonate: 1, abosMonate: 3, einladungenTage: 30 })).toMatchObject({ bestellungen: 1 })
  })
})
