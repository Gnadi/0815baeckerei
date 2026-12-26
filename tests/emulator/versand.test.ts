import { deleteApp, initializeApp, type App } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { raeumeAuf } from '../../functions/src/aufraeumen'
import { MAX_VERSUCHE, versende, wiederhole, type Ausgehend, type Postausgang } from '../../functions/src/versand'

// Versand der E-Mails aus `mail/` gegen den Firestore-Emulator (npm run test:emulator).
const PROJEKT = 'demo-semmelpost'
const VON = 'Semmelpost <bestellung@semmelpost.at>'
let app: App
let db: Firestore
const JETZT = new Date('2026-12-13T10:00:00Z')

beforeAll(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Nur gegen den Emulator: npm run test:emulator')
  app = initializeApp({ projectId: PROJEKT }, 'versand-test')
  db = getFirestore(app)
})
afterAll(async () => { await deleteApp(app) })
beforeEach(async () => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJEKT}/databases/(default)/documents`, { method: 'DELETE' })
})

function attrappe(fehler?: string) {
  const gesendet: Ausgehend[] = []
  const post: Postausgang = {
    senden: async (m) => {
      if (fehler) throw new Error(fehler)
      gesendet.push(m)
    },
  }
  return { post, gesendet }
}

const mail = (extra: Record<string, unknown> = {}) => ({
  to: 'kundin@example.at',
  replyTo: 'info@kornblume.at',
  message: { subject: 'Deine Bestellung', text: 'Danke', html: '<p>Danke</p>' },
  ...extra,
})
const lies = async (id: string) => (await db.doc(`mail/${id}`).get()).data() as Record<string, any>

describe('Versand', () => {
  it('verschickt mit dem Absender aus der Konfiguration und markiert als SUCCESS', async () => {
    await db.doc('mail/a').set(mail({ from: 'chef@boese.at' }))
    const { post, gesendet } = attrappe()
    expect(await versende(db, 'a', post, VON, JETZT)).toBe('gesendet')
    expect(gesendet).toEqual([{ from: VON, to: 'kundin@example.at', replyTo: 'info@kornblume.at', subject: 'Deine Bestellung', text: 'Danke', html: '<p>Danke</p>' }])
    expect((await lies('a')).delivery).toMatchObject({ state: 'SUCCESS', attempts: 1 })
    // Nach dem Versand bleibt nur der Nachweis: kein Inhalt, keine volle Adresse.
    expect(await lies('a')).toMatchObject({ message: null, to: '…@example.at', replyTo: null })
  })

  it('schreibt keine E-Mail-Adressen aus SMTP-Fehlern ins Dokument', async () => {
    await db.doc('mail/a').set(mail())
    const { post } = attrappe('550 5.1.1 <kundin@example.at>: Recipient address rejected')
    expect(await versende(db, 'a', post, VON, JETZT)).toBe('spaeter')
    const fehler = (await lies('a')).delivery.error as string
    expect(fehler).not.toContain('kundin@')
    expect(fehler).toContain('…@example.at')
  })

  it('verschickt nichts doppelt, auch wenn der Trigger zweimal auslöst', async () => {
    await db.doc('mail/a').set(mail())
    const { post, gesendet } = attrappe()
    const [x, y] = await Promise.all([versende(db, 'a', post, VON, JETZT), versende(db, 'a', post, VON, JETZT)])
    expect([x, y].sort()).toEqual(['gesendet', 'uebersprungen'])
    expect(await versende(db, 'a', post, VON, JETZT)).toBe('uebersprungen')
    expect(gesendet).toHaveLength(1)
  })

  it('lehnt mehrere Empfänger:innen, Zeilenumbrüche und fehlende Teile ab', async () => {
    await db.doc('mail/mehrere').set(mail({ to: 'a@example.at, b@example.at' }))
    await db.doc('mail/umbruch').set(mail({ message: { subject: 'Hallo\nBcc: x@example.at', text: 't', html: 'h' } }))
    await db.doc('mail/leer').set({ to: 'a@example.at' })
    const { post, gesendet } = attrappe()
    for (const id of ['mehrere', 'umbruch', 'leer']) {
      expect(await versende(db, id, post, VON, JETZT)).toBe('ungueltig')
      expect((await lies(id)).delivery).toMatchObject({ state: 'ERROR', error: 'ungueltig' })
    }
    expect(gesendet).toHaveLength(0)
  })

  it('merkt sich einen Fehler als RETRY, und wiederhole schickt später', async () => {
    await db.doc('mail/a').set(mail())
    expect(await versende(db, 'a', attrappe('SMTP down').post, VON, JETZT)).toBe('spaeter')
    expect((await lies('a')).delivery).toMatchObject({ state: 'RETRY', attempts: 1, error: 'SMTP down' })
    const { post, gesendet } = attrappe()
    expect(await wiederhole(db, post, VON, JETZT)).toMatchObject({ gesendet: 1 })
    expect(gesendet).toHaveLength(1)
    expect((await lies('a')).delivery).toMatchObject({ state: 'SUCCESS', attempts: 2 })
  })

  it(`gibt nach ${MAX_VERSUCHE} Versuchen auf und trägt endTime ein, damit aufgeräumt wird`, async () => {
    await db.doc('mail/a').set(mail({ delivery: { state: 'RETRY', attempts: MAX_VERSUCHE - 1 } }))
    expect(await versende(db, 'a', attrappe('Schlüssel falsch').post, VON, JETZT)).toBe('aufgegeben')
    expect((await lies('a')).delivery).toMatchObject({ state: 'ERROR', attempts: MAX_VERSUCHE })
    const spaeter = new Date(JETZT.getTime() + 31 * 86_400_000)
    expect(await raeumeAuf(db, spaeter)).toMatchObject({ mails: 1 })
  })

  it('nimmt eine liegen gebliebene Mail nach zehn Minuten wieder auf, eine frische nicht', async () => {
    await db.doc('mail/frisch').set(mail({ delivery: { state: 'PROCESSING', attempts: 1, startTime: new Date(JETZT.getTime() - 2 * 60_000) } }))
    await db.doc('mail/alt').set(mail({ delivery: { state: 'PROCESSING', attempts: 1, startTime: new Date(JETZT.getTime() - 11 * 60_000) } }))
    const { post, gesendet } = attrappe()
    expect(await wiederhole(db, post, VON, JETZT)).toMatchObject({ gesendet: 1, uebersprungen: 1 })
    expect(gesendet).toHaveLength(1)
    expect((await lies('alt')).delivery.state).toBe('SUCCESS')
    expect((await lies('frisch')).delivery.state).toBe('PROCESSING')
  })
})
