import { FOTO_MAX_BYTES } from '../../src/shared/bilder'
import { deleteApp, initializeApp, type App } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { ladeBild, listeFotos, loescheFoto, speichereFoto, type Ablage } from '../../functions/src/fotos'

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
  async speichere(pfad, daten) {
    // Wie ifGenerationMatch 0 in index.ts: Ein belegter Platz wird nie ersetzt.
    if (dateien.has(pfad) || besetztVonAnderen.has(pfad)) return false
    dateien.set(pfad, { daten, typ: 'image/jpeg', angelegt: 9 })
    return true
  },
  async loesche(pfad) { dateien.delete(pfad) },
}
/** Plätze, die zwischen Auflisten und Speichern jemand anderes belegt (gleichzeitiges Hochladen). */
const besetztVonAnderen = new Set<string>()
const jpeg = (groesse = 100) => { const d = Buffer.alloc(groesse, 7); d[0] = 0xff; d[1] = 0xd8; d[2] = 0xff; return d.toString('base64') }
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
  besetztVonAnderen.clear()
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

describe('speichereFoto', () => {
  it('legt ein JPEG auf den ersten freien Platz – für jedes Mitglied', async () => {
    const e = await speichereFoto(db, ablage, anrufer('helfer'), { baeckereiId: 'b1', daten: jpeg() })
    expect(e).toMatchObject({ ok: true, foto: { pfad: 'fotos/b1/1.jpg' } })
    expect(dateien.get('fotos/b1/1.jpg')?.daten.length).toBe(100)
    // Ist der nächste freie Platz inzwischen belegt, geht es weiter, statt etwas zu ersetzen.
    besetztVonAnderen.add('fotos/b1/2.jpg')
    expect(await speichereFoto(db, ablage, anrufer('inhaber'), { baeckereiId: 'b1', daten: jpeg() })).toMatchObject({ ok: true, foto: { pfad: 'fotos/b1/3.jpg' } })
    expect(dateien.get('fotos/b1/0.jpg')?.daten.toString()).toBe('alt')
  })
  it('höchstens 24, nur JPEG, nicht zu groß', async () => {
    expect(await speichereFoto(db, ablage, anrufer('helfer'), { baeckereiId: 'b1', daten: Buffer.from('<svg/>').toString('base64') })).toEqual({ ok: false, grund: 'kein-jpeg' })
    expect(await speichereFoto(db, ablage, anrufer('helfer'), { baeckereiId: 'b1', daten: jpeg(FOTO_MAX_BYTES) })).toEqual({ ok: false, grund: 'zu-gross' })
    expect(await speichereFoto(db, ablage, anrufer('helfer'), { baeckereiId: 'b1', daten: 'x'.repeat(3_000_000) })).toEqual({ ok: false, grund: 'zu-gross' })
    for (let i = 0; i < 24; i++) dateien.set(`fotos/b1/${i}.jpg`, { daten: Buffer.from('x'), typ: 'image/jpeg', angelegt: 1 })
    expect(await speichereFoto(db, ablage, anrufer('helfer'), { baeckereiId: 'b1', daten: jpeg() })).toEqual({ ok: false, grund: 'voll' })
  })
  it('nie in eine fremde Bäckerei, nie ohne Mitgliedschaft, nie mit Pfad in der ID', async () => {
    expect(await speichereFoto(db, ablage, anrufer('fremd'), { baeckereiId: 'b1', daten: jpeg() })).toEqual({ ok: false, grund: 'kein-mitglied' })
    expect(await speichereFoto(db, ablage, anrufer('helfer'), { baeckereiId: 'b2', daten: jpeg() })).toEqual({ ok: false, grund: 'kein-mitglied' })
    expect(await speichereFoto(db, ablage, anrufer('helfer'), { baeckereiId: 'b1/../b2', daten: jpeg() })).toEqual({ ok: false, grund: 'ungueltig' })
    expect(await speichereFoto(db, ablage, anrufer('helfer'), { baeckereiId: 'b1' })).toEqual({ ok: false, grund: 'ungueltig' })
    expect([...dateien.keys()].filter((p) => p.startsWith('fotos/b2/'))).toEqual(['fotos/b2/0.jpg'])
  })
})

describe('loescheFoto', () => {
  it('löscht Fotos der eigenen Bäckerei, keine fremden und nichts anderes', async () => {
    expect(await loescheFoto(db, ablage, anrufer('helfer'), { pfad: 'fotos/b1/0.jpg' })).toEqual({ ok: true })
    expect(dateien.has('fotos/b1/0.jpg')).toBe(false)
    expect(await loescheFoto(db, ablage, anrufer('helfer'), { pfad: 'fotos/b2/0.jpg' })).toEqual({ ok: false, grund: 'kein-mitglied' })
    expect(await loescheFoto(db, ablage, anrufer('inhaber'), { pfad: 'logos/b1/abc-symbol.png' })).toEqual({ ok: false, grund: 'ungueltig' })
    expect(await loescheFoto(db, ablage, anrufer('helfer'), { pfad: 'fotos/b1/../b2/0.jpg' })).toEqual({ ok: false, grund: 'ungueltig' })
    expect(dateien.has('fotos/b2/0.jpg') && dateien.has('logos/b1/abc-symbol.png')).toBe(true)
  })
})
