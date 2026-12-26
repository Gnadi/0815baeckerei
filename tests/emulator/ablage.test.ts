import { deleteApp, initializeApp, type App } from 'firebase-admin/app'
import { getStorage } from 'firebase-admin/storage'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { ablageIn } from '../../functions/src/ablage'

// Der Storage-Adapter der Fotos (functions/src/ablage.ts) gegen den Storage-Emulator. fotos.test.ts prüft die
// Logik mit einer Attrappe; hier geht es darum, dass ein belegter Platz nie ersetzt wird.

const BUCKET = 'demo-semmelpost.appspot.com'
let app: App
const bucket = () => getStorage(app).bucket(BUCKET)
const ablage = ablageIn(bucket)

beforeAll(() => {
  if (!process.env.FIREBASE_STORAGE_EMULATOR_HOST) throw new Error('Nur gegen den Emulator: npm run test:emulator')
  app = initializeApp({ projectId: 'demo-semmelpost', storageBucket: BUCKET }, 'ablage-test')
})
afterAll(async () => { await deleteApp(app) })
beforeEach(async () => { await bucket().deleteFiles({ prefix: 'fotos/' }) })

describe('Ablage der Fotos in Storage', () => {
  it('legt an, listet mit ID und lädt wieder', async () => {
    expect(await ablage.speichere('fotos/b1/0.jpg', Buffer.from('erstes'), 'id-1')).toBe(true)
    const liste = await ablage.liste('fotos/b1')
    expect(liste).toEqual([{ pfad: 'fotos/b1/0.jpg', id: 'id-1', angelegt: expect.any(Number) }])
    const geladen = await ablage.lade('fotos/b1/0.jpg')
    expect(geladen?.typ).toBe('image/jpeg')
    expect(geladen?.daten.toString()).toBe('erstes')
  })
  it('ersetzt nie ein Foto auf einem belegten Platz', async () => {
    // Der Storage-Emulator beachtet ifGenerationMatch nicht (zweimal 200), Cloud Storage antwortet mit 412.
    // Deshalb mit einer Attrappe: Die Bedingung muss mitgehen, und 412 heißt „belegt“, nicht Fehler.
    const aufrufe: unknown[] = []
    let antwort: Error & { code?: number } | null = null
    const attrappe = { file: () => ({ save: async (_d: Buffer, o: unknown) => { aufrufe.push(o); if (antwort) throw antwort } }) }
    const a = ablageIn(() => attrappe as never)
    expect(await a.speichere('fotos/b1/0.jpg', Buffer.from('x'), 'id-1')).toBe(true)
    expect(aufrufe[0]).toMatchObject({ preconditionOpts: { ifGenerationMatch: 0 }, metadata: { metadata: { id: 'id-1' } } })
    antwort = Object.assign(new Error('precondition failed'), { code: 412 })
    expect(await a.speichere('fotos/b1/0.jpg', Buffer.from('y'), 'id-2')).toBe(false)
    antwort = Object.assign(new Error('kaputt'), { code: 503 })
    await expect(a.speichere('fotos/b1/0.jpg', Buffer.from('y'), 'id-2')).rejects.toThrow('kaputt')
  })
  it('listet nur den eigenen Ordner, löscht ohne Fehler auch Fehlendes', async () => {
    await ablage.speichere('fotos/b1/0.jpg', Buffer.from('a'), 'a')
    await ablage.speichere('fotos/b10/0.jpg', Buffer.from('b'), 'b')
    expect((await ablage.liste('fotos/b1')).map((f) => f.pfad)).toEqual(['fotos/b1/0.jpg'])
    await ablage.loesche('fotos/b1/0.jpg')
    await ablage.loesche('fotos/b1/0.jpg')
    expect(await ablage.lade('fotos/b1/0.jpg')).toBeNull()
  })
})
