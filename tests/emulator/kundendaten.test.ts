import { deleteApp, initializeApp, type App } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { legeBaeckereiAn } from '../../functions/src/anlegen'
import { kundendatenAuskunft, loescheKundendaten } from '../../functions/src/kundendaten'

// Auskunft und Löschung für die Kundschaft (DSGVO Art. 15 und 17) gegen den Firestore-Emulator.
const PROJEKT = 'demo-semmelpost'
const JETZT = new Date(Date.UTC(2026, 11, 10, 10, 0))
let app: App
let db: Firestore
let id: string

const bestellung = (liefertag: string, status: string, email = 'anna@beispiel.at') => ({
  baeckereiId: id, liefertag, status, nummer: 'K7X', positionen: [{ id: 'semmel', name: 'Semmel', preis: 0.6, menge: 2 }], gesamt: 1.2,
  kunde: { name: 'Anna Probe', email, telefon: '0664 1' }, adresse: { strasse: 'Hauptstraße', hausnummer: '3', stock: '', plz: '4020' },
  hinweis: 'Türcode 1234', zugangHash: 'geheim',
})

beforeAll(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Nur gegen den Emulator: npm run test:emulator')
  app = initializeApp({ projectId: PROJEKT }, 'kundendaten-test')
  db = getFirestore(app)
})
afterAll(async () => { await deleteApp(app) })
beforeEach(async () => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJEKT}/databases/(default)/documents`, { method: 'DELETE' })
  const e = await legeBaeckereiAn(db, 'inhaber', { name: 'Backstube Kornblume', ort: 'Linz', slug: 'kornblume', sprache: 'de' })
  if (!e.ok) throw new Error(e.grund)
  id = e.baeckereiId
  await db.doc('bestellungen/alt').set(bestellung('2026-11-28', 'geliefert'))
  await db.doc('bestellungen/storniert').set(bestellung('2026-12-12', 'storniert'))
  await db.doc('bestellungen/andere').set(bestellung('2026-11-28', 'geliefert', 'ben@beispiel.at'))
  await db.doc('abos/gekuendigt').set({ baeckereiId: id, status: 'gekuendigt', kunde: { name: 'Anna Probe', email: 'anna@beispiel.at', telefon: '' }, adresse: {}, zugangHashes: ['x'] })
})

describe('Kundendaten', () => {
  it('Auskunft: alles zur E-Mail-Adresse, ohne Schlüssel-Hashes, Groß-/Kleinschreibung egal', async () => {
    const e = await kundendatenAuskunft(db, { uid: 'inhaber' }, { baeckereiId: id, email: ' Anna@Beispiel.at ' })
    if (!e.ok) throw new Error(e.grund)
    expect(e.bestellungen.map((b) => b.id).sort()).toEqual(['alt', 'storniert'])
    expect(e.abos.map((a) => a.id)).toEqual(['gekuendigt'])
    expect(JSON.stringify(e)).not.toContain('geheim')
    expect(e.bestellungen[0]).toMatchObject({ hinweis: 'Türcode 1234', kunde: { name: 'Anna Probe' } })
  })

  it('Löschen leert die Personendaten, die Bestellungen bleiben', async () => {
    expect(await loescheKundendaten(db, { uid: 'inhaber' }, { baeckereiId: id, email: 'anna@beispiel.at' }, JETZT)).toEqual({ ok: true, bestellungen: 2, abos: 1 })
    const b = (await db.doc('bestellungen/alt').get()).data()!
    expect(b).toMatchObject({ kunde: { name: '', email: '', telefon: '' }, adresse: { strasse: '', plz: '' }, hinweis: '', gesamt: 1.2 })
    expect((await db.doc('bestellungen/andere').get()).data()?.kunde.name).toBe('Anna Probe')
  })

  it('eine Firma mit dieser Adresse steht in der Auskunft (ohne Preise) und muss zuerst gelöscht werden', async () => {
    await db.doc('firmen/hotel').set({ baeckereiId: id, name: 'Hotel Probe', email: 'anna@beispiel.at', ansprechperson: 'Anna Probe', preise: [{ produktId: 'semmel', preis: 0.4321 }], zugangHash: 'geheim' })
    await db.doc('bestellungen/alt').update({ firmaId: 'hotel', firmaName: 'Hotel Probe', firmaOrtName: 'Küche', lieferhinweis: 'hinten' })
    const e = await kundendatenAuskunft(db, { uid: 'inhaber' }, { baeckereiId: id, email: 'anna@beispiel.at' })
    if (!e.ok) throw new Error(e.grund)
    expect(e.firmen).toMatchObject([{ id: 'hotel', name: 'Hotel Probe', ansprechperson: 'Anna Probe' }])
    expect(JSON.stringify(e)).not.toMatch(/geheim|0\.4321/)
    expect(await loescheKundendaten(db, { uid: 'inhaber' }, { baeckereiId: id, email: 'anna@beispiel.at' }, JETZT)).toEqual({ ok: false, grund: 'noch-offen' })
    await db.doc('firmen/hotel').delete()
    expect(await loescheKundendaten(db, { uid: 'inhaber' }, { baeckereiId: id, email: 'anna@beispiel.at' }, JETZT)).toMatchObject({ ok: true })
    expect((await db.doc('bestellungen/alt').get()).data()).toMatchObject({ firmaId: 'hotel', firmaName: '', firmaOrtName: '', lieferhinweis: '' })
  })

  it('nicht, solange etwas offen ist', async () => {
    await db.doc('bestellungen/offen').set(bestellung('2026-12-12', 'neu'))
    expect(await loescheKundendaten(db, { uid: 'inhaber' }, { baeckereiId: id, email: 'anna@beispiel.at' }, JETZT)).toEqual({ ok: false, grund: 'noch-offen' })
    await db.doc('bestellungen/offen').delete()
    await db.doc('abos/laeuft').set({ baeckereiId: id, status: 'aktiv', kunde: { name: 'Anna', email: 'anna@beispiel.at', telefon: '' } })
    expect(await loescheKundendaten(db, { uid: 'inhaber' }, { baeckereiId: id, email: 'anna@beispiel.at' }, JETZT)).toEqual({ ok: false, grund: 'noch-offen' })
  })

  it('nur mit dem Recht „bestellungen“ und mit einer E-Mail-Adresse', async () => {
    await db.doc(`baeckereien/${id}`).update({ 'mitglieder.helfer': 'mitarbeit', 'rechte.helfer': ['lieferung'] })
    expect(await kundendatenAuskunft(db, { uid: 'helfer' }, { baeckereiId: id, email: 'anna@beispiel.at' })).toEqual({ ok: false, grund: 'nicht-erlaubt' })
    expect(await kundendatenAuskunft(db, { uid: 'inhaber' }, { baeckereiId: id, email: 'keine-adresse' })).toEqual({ ok: false, grund: 'eingabe-ungueltig' })
  })
})
