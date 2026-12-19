import { deleteApp, initializeApp, type App } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { aendereAboAlsBaeckerei, fuehreAboAus } from '../../functions/src/abo'
import { legeBaeckereiAn } from '../../functions/src/anlegen'
import { trageEin } from '../../functions/src/eintragen'
import { IMPRESSUM } from './impressum'

// Bestellungen, die die Bäckerei selbst einträgt (Anruf, Zettel im Geschäft), gegen den
// Firestore-Emulator. Zeiten in Wien: Bestellschluss für Samstag ist Freitag 18:00, die
// Backstube beginnt Samstag 3:00.
const PROJEKT = 'demo-semmelpost'
const FREITAG_ABEND = new Date(Date.UTC(2026, 10, 27, 17, 30)) // 18:30 – nach dem Bestellschluss
const SAMSTAG_FRUEH = new Date(Date.UTC(2026, 10, 28, 2, 30)) // 3:30 – die Backstube läuft
const DI_1 = new Date(Date.UTC(2026, 11, 1, 10, 0))
const URL = (slug: string) => `https://${slug}.semmelpost.test`

let app: App
let db: Firestore
let baeckereiId: string

const EINSTELLUNGEN = {
  liefertage: [0, 1, 2, 3, 4, 5, 6], bestellschluss: { tageVorher: 1, uhrzeit: '18:00' }, backbeginn: '3:00',
  zeitfenster: ['6:30', '7:00'], fensterMinuten: 30, liefergebuehr: 2, gratisAb: 20, kapazitaet: 3,
  kartenzahlung: false, liefergebiet: { plz: ['4020'], strassen: [] }, vorausTage: 4,
}
const daten = (mehr: Record<string, unknown> = {}) => ({
  name: 'Frau Huber', email: '', telefon: '0732 123', strasse: 'Hauptstraße', hausnummer: '3', stock: '', plz: '4020', hinweis: '',
  zeit: '7:00', zahlung: 'bar', abo: false, erinnern: true, ...mehr,
})
const eintrag = (korb: Record<string, number>, mehr: Record<string, unknown> = {}) =>
  ({ baeckereiId, liefertag: '2026-11-28', korb, daten: daten(), sprache: 'de', ...mehr })
const am = (jetzt: Date) => ({ url: URL, jetzt })
const mails = async () => (await db.collection('mail').get()).docs.map((d) => d.data())

async function leeren() {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJEKT}/databases/(default)/documents`, { method: 'DELETE' })
}

beforeAll(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Nur gegen den Emulator: npm run test:emulator')
  app = initializeApp({ projectId: PROJEKT }, 'eintragen-test')
  db = getFirestore(app)
})
afterAll(async () => { await deleteApp(app) })

beforeEach(async () => {
  await leeren()
  const e = await legeBaeckereiAn(db, 'inhaber', { name: 'Backstube Kornblume', ort: 'Linz', slug: 'kornblume', sprache: 'de' }, new Date(), 'backstube@kornblume.test')
  if (!e.ok) throw new Error(e.grund)
  baeckereiId = e.baeckereiId
  // Benachrichtigung an: Die Bäckerei soll trotzdem keine E-Mail über ihren eigenen Eintrag bekommen.
  await db.doc(`baeckereien/${baeckereiId}`).update({
    benachrichtigung: { email: 'backstube@kornblume.test', bestellungen: true },
    'mitglieder.helfer': 'mitarbeit', 'rechte.helfer': ['sortiment'],
    'mitglieder.packer': 'mitarbeit', 'rechte.packer': ['bestellungen'],
  })
  await db.doc(`baeckereiSeiten/${baeckereiId}`).set({
    name: 'Backstube Kornblume', slug: 'kornblume', einstellungen: EINSTELLUNGEN, kontakt: IMPRESSUM,
    produkte: [
      { id: 'semmel', name: 'Kaisersemmel', notiz: '', preis: 0.6, form: 'semmel', kontingent: 5, allergene: ['A'] },
      { id: 'brot', name: 'Bauernbrot', notiz: '', preis: 4.9, form: 'laib', kontingent: 10, allergene: ['A'] },
    ],
  })
})

describe('trageEin', () => {
  it('ohne E-Mail, nach dem Bestellschluss: angelegt und gezählt, aber keine Post', async () => {
    const e = await trageEin(db, 'inhaber', eintrag({ semmel: 4 }), am(FREITAG_ABEND))
    if (!e.ok) throw new Error(e.grund)
    const b = (await db.doc(`bestellungen/${e.id}`).get()).data()!
    expect(b).toMatchObject({ liefertag: '2026-11-28', status: 'neu', eingetragenVon: 'inhaber', erinnern: false, erinnert: true, gesamt: 4.4 })
    expect(b.kunde).toEqual({ name: 'Frau Huber', email: '', telefon: '0732 123' })
    expect((await db.doc(`belegung/${baeckereiId}_2026-11-28`).get()).data()).toMatchObject({ bestellungen: 1, stueck: { semmel: 4 } })
    expect(await mails()).toEqual([])
  })

  it('mit E-Mail bekommt die Kundschaft die Bestätigung mit Link, die Bäckerei nichts', async () => {
    const e = await trageEin(db, 'packer', eintrag({ brot: 1 }, { daten: daten({ email: 'Huber@Beispiel.at' }) }), am(FREITAG_ABEND))
    if (!e.ok) throw new Error(e.grund)
    const alle = await mails()
    expect(alle.map((m) => m.to)).toEqual(['huber@beispiel.at'])
    expect(alle[0].message.text).toContain(`/bestellung/${e.id}?k=${e.token}`)
  })

  it('nur für Mitglieder mit dem Recht „bestellungen“', async () => {
    expect(await trageEin(db, 'fremd', eintrag({ semmel: 1 }), am(FREITAG_ABEND))).toEqual({ ok: false, grund: 'nicht-erlaubt' })
    expect(await trageEin(db, 'helfer', eintrag({ semmel: 1 }), am(FREITAG_ABEND))).toEqual({ ok: false, grund: 'nicht-erlaubt' })
    expect(await trageEin(db, 'inhaber', eintrag({ semmel: 1 }, { baeckereiId: 'gibtsnicht' }), am(FREITAG_ABEND))).toEqual({ ok: false, grund: 'nicht-erlaubt' })
  })

  it('nicht mehr, wenn die Backstube läuft, und nicht an Schließtagen', async () => {
    expect(await trageEin(db, 'inhaber', eintrag({ semmel: 1 }), am(SAMSTAG_FRUEH))).toEqual({ ok: false, grund: 'tag-nicht-bestellbar' })
    await db.doc(`baeckereiSeiten/${baeckereiId}`).update({ einstellungen: { ...EINSTELLUNGEN, geschlossen: [{ von: '2026-11-28', bis: '2026-11-28' }] } })
    expect(await trageEin(db, 'inhaber', eintrag({ semmel: 1 }), am(FREITAG_ABEND))).toEqual({ ok: false, grund: 'tag-nicht-bestellbar' })
  })

  it('mit E-Mail höchstens drei Bestellungen je Adresse und Tag – jede verschickt eine E-Mail', async () => {
    await db.doc(`baeckereiSeiten/${baeckereiId}`).update({ 'einstellungen.kapazitaet': 0 })
    const mit = daten({ email: 'huber@beispiel.at' })
    for (let i = 0; i < 3; i++) expect((await trageEin(db, 'inhaber', eintrag({ brot: 1 }, { daten: mit }), am(FREITAG_ABEND))).ok).toBe(true)
    expect(await trageEin(db, 'inhaber', eintrag({ brot: 1 }, { daten: mit }), am(FREITAG_ABEND))).toEqual({ ok: false, grund: 'zu-viele-bestellungen' })
    // Ohne E-Mail geht keine Post raus – da gibt es keine Grenze.
    for (let i = 0; i < 4; i++) expect((await trageEin(db, 'inhaber', eintrag({ brot: 1 }), am(FREITAG_ABEND))).ok).toBe(true)
  })

  it('ohne Begrenzung (Kapazität 0) ist ein Tag nie voll', async () => {
    await db.doc(`baeckereiSeiten/${baeckereiId}`).update({ 'einstellungen.kapazitaet': 0 })
    for (let i = 0; i < 5; i++) expect((await trageEin(db, 'inhaber', eintrag({ brot: 1 }), am(FREITAG_ABEND))).ok).toBe(true)
  })

  it('dieselben Grenzen wie auf dem Zettel', async () => {
    expect(await trageEin(db, 'inhaber', eintrag({ semmel: 6 }), am(FREITAG_ABEND))).toEqual({ ok: false, grund: 'zu-wenig', produkte: ['semmel'] })
    expect(await trageEin(db, 'inhaber', eintrag({ semmel: 1 }, { daten: daten({ zeit: '5:00' }) }), am(FREITAG_ABEND))).toEqual({ ok: false, grund: 'zeit-ungueltig' })
    expect(await trageEin(db, 'inhaber', eintrag({ semmel: 1 }, { daten: daten({ email: 'kaputt' }) }), am(FREITAG_ABEND))).toEqual({ ok: false, grund: 'eingabe-ungueltig' })
    for (let i = 0; i < 3; i++) expect((await trageEin(db, 'inhaber', eintrag({ brot: 1 }), am(FREITAG_ABEND))).ok).toBe(true)
    expect(await trageEin(db, 'inhaber', eintrag({ brot: 1 }), am(FREITAG_ABEND))).toEqual({ ok: false, grund: 'voll' })
  })
})

describe('Abo ohne E-Mail', () => {
  it('läuft wie jedes Abo, nur ohne Post, und die Bäckerei verwaltet es', async () => {
    const e = await trageEin(db, 'inhaber', eintrag({ semmel: 2 }, { daten: daten({ abo: true }) }), am(FREITAG_ABEND))
    if (!e.ok || !e.abo) throw new Error(e.ok ? 'kein Abo' : e.grund)
    expect((await db.doc(`abos/${e.abo.id}`).get()).data()).toMatchObject({ wochentag: 6, status: 'aktiv', eingetragenVon: 'inhaber' })

    expect(await fuehreAboAus(db, e.abo.id, am(DI_1))).toBe('angelegt')
    const aus = (await db.collection('bestellungen').where('aboId', '==', e.abo.id).where('ausAbo', '==', true).get()).docs.map((d) => d.data())
    expect(aus.map((b) => b.liefertag)).toEqual(['2026-12-05'])

    expect(await aendereAboAlsBaeckerei(db, 'fremd', e.abo.id, { art: 'kuendigen' }, am(DI_1))).toEqual({ ok: false, grund: 'nicht-gefunden' })
    expect(await aendereAboAlsBaeckerei(db, 'helfer', e.abo.id, { art: 'kuendigen' }, am(DI_1))).toEqual({ ok: false, grund: 'nicht-gefunden' })
    expect(await aendereAboAlsBaeckerei(db, 'packer', e.abo.id, { art: 'pausieren', bis: '2026-12-12' }, am(DI_1))).toEqual({ ok: true })
    // Pausieren storniert die schon angelegte Bestellung aus dem Abo, die Bestellung vom Anfang bleibt.
    expect((await db.collection('bestellungen').where('aboId', '==', e.abo.id).where('status', '==', 'storniert').get()).size).toBe(1)
    expect((await db.doc(`abos/${e.abo.id}`).get()).data()).toMatchObject({ status: 'pausiert', pausiertBis: '2026-12-12' })
    expect(await aendereAboAlsBaeckerei(db, 'inhaber', e.abo.id, { art: 'kuendigen' }, am(DI_1))).toEqual({ ok: true })
    // Wie bei jedem Abo meldet sich die vom Abo angelegte Bestellung bei der Bäckerei (wenn sie das
    // eingeschaltet hat) – an die Kundschaft geht nichts, auch nicht beim Pausieren und Kündigen.
    expect((await mails()).map((m) => m.to)).toEqual(['backstube@kornblume.test'])
  })

  it('mit E-Mail: höchstens ein Abo pro E-Mail und Wochentag, wie auf dem Zettel', async () => {
    const mit = daten({ abo: true, email: 'huber@beispiel.at' })
    expect((await trageEin(db, 'inhaber', eintrag({ semmel: 1 }, { daten: mit }), am(FREITAG_ABEND))).ok).toBe(true)
    expect(await trageEin(db, 'inhaber', eintrag({ brot: 1 }, { daten: mit }), am(FREITAG_ABEND))).toEqual({ ok: false, grund: 'abo-schon-da' })
    // Ohne E-Mail lässt sich nichts vergleichen: zwei Nachbarinnen dürfen beide anrufen.
    expect((await trageEin(db, 'inhaber', eintrag({ semmel: 1 }, { daten: daten({ abo: true }) }), am(FREITAG_ABEND))).ok).toBe(true)
    expect((await trageEin(db, 'inhaber', eintrag({ semmel: 1 }, { daten: daten({ abo: true, name: 'Herr Maier' }) }), am(FREITAG_ABEND))).ok).toBe(true)
  })
})
