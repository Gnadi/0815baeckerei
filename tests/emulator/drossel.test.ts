import { deleteApp, initializeApp, type App } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { drossle, DROSSEL, ipBereich } from '../../functions/src/drossel'

// Die Drossel gegen Missbrauch gegen den Firestore-Emulator (npm run test:emulator).
const PROJEKT = 'demo-semmelpost'
let app: App
let db: Firestore
const G = { art: 'test', grenze: 3, fensterMs: 60_000 }

beforeAll(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Nur gegen den Emulator: npm run test:emulator')
  app = initializeApp({ projectId: PROJEKT }, 'drossel-test')
  db = getFirestore(app)
})
afterAll(async () => { await deleteApp(app) })
beforeEach(async () => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJEKT}/databases/(default)/documents`, { method: 'DELETE' })
})

describe('Drossel', () => {
  it('lässt bis zur Grenze durch, danach erst im nächsten Fenster', async () => {
    const t0 = new Date('2026-11-28T10:00:00Z')
    const bei = (ms: number) => drossle(db, G, '203.0.113.7', new Date(t0.getTime() + ms))
    expect([await bei(0), await bei(1000), await bei(2000), await bei(3000)]).toEqual([true, true, true, false])
    expect(await bei(59_000)).toBe(false)
    expect(await bei(61_000)).toBe(true)
  })

  it('zählt Schlüssel und Arten getrennt und speichert keine IP-Adresse', async () => {
    for (let i = 0; i < 3; i++) await drossle(db, G, '203.0.113.7')
    expect(await drossle(db, G, '203.0.113.7')).toBe(false)
    expect(await drossle(db, G, '198.51.100.1')).toBe(true)
    expect(await drossle(db, { ...G, art: 'anders' }, '203.0.113.7')).toBe(true)
    const docs = (await db.collection(DROSSEL).get()).docs
    expect(JSON.stringify(docs.map((d) => [d.id, d.data()]))).not.toContain('203.0.113.7')
    expect(docs.every((d) => d.data().ablauf)).toBe(true)
  })

  it('auch gleichzeitig nicht mehr als die Grenze', async () => {
    const e = await Promise.all(Array.from({ length: 6 }, () => drossle(db, G, 'gleichzeitig')))
    expect(e.filter(Boolean)).toHaveLength(3)
  })
})

describe('ipBereich', () => {
  it('zählt IPv6 je /64 – ein Anschluss hat Milliarden Adressen darin', () => {
    expect(ipBereich('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64')
    expect(ipBereich('2001:db8:1:2:ffff:ffff:ffff:ffff')).toBe('2001:db8:1:2::/64')
    expect(ipBereich('2001:db8::1')).toBe('2001:db8:0:0::/64')
    expect(ipBereich('[2001:db8:1:2::1]')).toBe('2001:db8:1:2::/64')
    expect(ipBereich('fe80::1%eth0')).toBe('fe80:0:0:0::/64')
  })
  it('lässt IPv4 und IPv4 in IPv6 als einzelne Adresse', () => {
    expect(ipBereich('203.0.113.7')).toBe('203.0.113.7')
    expect(ipBereich('::ffff:203.0.113.7')).toBe('203.0.113.7')
    expect(ipBereich('')).toBe('')
  })
})
