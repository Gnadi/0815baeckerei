import { deleteApp, initializeApp, type App } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { ladeBild, listeFotos, type Ablage } from '../../functions/src/fotos'

// Fotos und Logo für die Beiträge, gelesen über die Function (npm run test:emulator). Storage ist hier eine
// Attrappe; geprüft wird, wer was lesen darf – das entscheidet allein das Modul, keine Storage-Regel.
const PROJEKT = 'demo-semmelpost'
let app: App
let db: Firestore

const dateien = new Map<string, { daten: Buffer; typ: string; angelegt: number }>()
const ablage: Ablage = {
  async lade(pfad) { return dateien.get(pfad) ?? null },
  async liste(ordner) {
    return [...dateien].filter(([p]) => p.startsWith(`${ordner}/`)).map(([pfad, d]) => ({ pfad, id: `id-${pfad}`, angelegt: d.angelegt }))
  },
}
const anrufer = (uid: string) => ({ uid, email: `${uid}@kornblume.test`, bestaetigt: true })

beforeAll(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Nur gegen den Emulator: npm run test:emulator')
  app = initializeApp({ projectId: PROJEKT }, 'fotos-test')
  db = getFirestore(app)
})
afterAll(async () => { await deleteApp(app) })

beforeEach(async () => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJEKT}/databases/(default)/documents`, { method: 'DELETE' })
  await db.doc('baeckereien/b1').set({ name: 'Kornblume', mitglieder: { inhaber: 'inhaber', helfer: 'mitarbeit' }, rechte: { helfer: ['bestellungen'] } })
  await db.doc('baeckereien/b2').set({ name: 'Anderswo', mitglieder: { fremd: 'inhaber' } })
  dateien.clear()
  dateien.set('fotos/b1/0.jpg', { daten: Buffer.from('alt'), typ: 'image/jpeg', angelegt: 1 })
  dateien.set('fotos/b1/5.jpg', { daten: Buffer.from('neu'), typ: 'image/jpeg', angelegt: 2 })
  dateien.set('fotos/b2/0.jpg', { daten: Buffer.from('fremd'), typ: 'image/jpeg', angelegt: 3 })
  dateien.set('logos/b1/abc-symbol.png', { daten: Buffer.from('logo'), typ: 'image/png', angelegt: 1 })
  dateien.set('logos/b2/xyz.png', { daten: Buffer.from('fremdes-logo'), typ: 'image/png', angelegt: 1 })
})

describe('listeFotos', () => {
  it('zeigt jedem Mitglied die Fotos der eigenen Bäckerei, die neuesten zuerst', async () => {
    const e = await listeFotos(db, ablage, anrufer('helfer'), { baeckereiId: 'b1' })
    expect(e.ok && e.fotos.map((f) => f.pfad)).toEqual(['fotos/b1/5.jpg', 'fotos/b1/0.jpg'])
  })
  it('niemandem sonst', async () => {
    expect(await listeFotos(db, ablage, anrufer('fremd'), { baeckereiId: 'b1' })).toEqual({ ok: false, grund: 'kein-mitglied' })
    expect(await listeFotos(db, ablage, anrufer('helfer'), { baeckereiId: 'baeckerei-gibtsnicht' })).toEqual({ ok: false, grund: 'kein-mitglied' })
    expect(await listeFotos(db, ablage, anrufer('helfer'), { baeckereiId: '../b2' })).toEqual({ ok: false, grund: 'ungueltig' })
    expect(await listeFotos(db, ablage, anrufer('helfer'), null)).toEqual({ ok: false, grund: 'ungueltig' })
  })
})

describe('ladeBild', () => {
  it('liefert Fotos und Logo der eigenen Bäckerei als Base64', async () => {
    expect(await ladeBild(db, ablage, anrufer('helfer'), { pfad: 'fotos/b1/5.jpg' })).toEqual({ ok: true, daten: Buffer.from('neu').toString('base64'), typ: 'image/jpeg' })
    expect(await ladeBild(db, ablage, anrufer('inhaber'), { pfad: 'logos/b1/abc-symbol.png' })).toMatchObject({ ok: true, typ: 'image/png' })
  })
  it('nichts aus fremden Bäckereien und keine anderen Pfade', async () => {
    expect(await ladeBild(db, ablage, anrufer('helfer'), { pfad: 'fotos/b2/0.jpg' })).toEqual({ ok: false, grund: 'kein-mitglied' })
    expect(await ladeBild(db, ablage, anrufer('helfer'), { pfad: 'logos/b2/xyz.png' })).toEqual({ ok: false, grund: 'kein-mitglied' })
    expect(await ladeBild(db, ablage, anrufer('fremd'), { pfad: 'fotos/b1/0.jpg' })).toEqual({ ok: false, grund: 'kein-mitglied' })
    expect(await listeFotos(db, ablage, anrufer('fremd'), { baeckereiId: 'b1' })).toEqual({ ok: false, grund: 'kein-mitglied' })
    expect(await ladeBild(db, ablage, anrufer('helfer'), { pfad: 'fotos/baeckerei-b2/0.jpg' })).toEqual({ ok: false, grund: 'kein-mitglied' })
    for (const pfad of ['fotos/b1/../../b2/0.jpg', 'fotos/b1/24.jpg', 'fotos/b1/0.png', 'mail/x', 'fotos/b1', '', 'logos/b1/../../fotos/b2/0.jpg']) {
      expect(await ladeBild(db, ablage, anrufer('helfer'), { pfad }), pfad).toEqual({ ok: false, grund: 'ungueltig' })
    }
    expect(await ladeBild(db, ablage, anrufer('helfer'), { pfad: 'fotos/b1/7.jpg' })).toEqual({ ok: false, grund: 'nicht-gefunden' })
  })
})
