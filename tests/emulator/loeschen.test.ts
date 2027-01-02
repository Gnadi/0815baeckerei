import { deleteApp, initializeApp, type App } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { aendereAbo } from '../../functions/src/abo'
import { legeBaeckereiAn } from '../../functions/src/anlegen'
import { bestelle } from '../../functions/src/bestellung'
import type { Ablage } from '../../functions/src/fotos'
import { speichereDauer } from '../../functions/src/dauer'
import { bestelleAlsFirma, speichereFirma } from '../../functions/src/firmen'
import { loescheBaeckerei, loescheKonto } from '../../functions/src/loeschen'
import { spiegeleSeite } from '../../functions/src/spiegel'
import { ladeEin, nimmAn } from '../../functions/src/team'
import { IMPRESSUM } from './impressum'

// Bäckerei und Konto selbst löschen (functions/src/loeschen.ts) gegen den Firestore-Emulator.
const PROJEKT = 'demo-semmelpost'
const FR_27 = new Date(Date.UTC(2026, 10, 27, 10, 0))
const URL = (slug: string) => `https://${slug}.semmelpost.test`
const am = { url: URL, jetzt: FR_27 }

let app: App
let db: Firestore
let id: string

const EINSTELLUNGEN = {
  liefertage: [0, 1, 2, 3, 4, 5, 6], bestellschluss: { tageVorher: 1, uhrzeit: '18:00' }, backbeginn: '3:00',
  zeitfenster: ['6:30', '7:00'], fensterMinuten: 30, liefergebuehr: 2, gratisAb: 20, kapazitaet: 0,
  kartenzahlung: false, liefergebiet: { plz: ['4020'], strassen: [] }, vorausTage: 4,
}
const daten = (email: string, abo: boolean) => ({
  name: 'Anna Probe', email, telefon: '', strasse: 'Hauptstraße', hausnummer: '3', stock: '', plz: '4020', hinweis: '', zeit: '7:00', zahlung: 'bar', abo, erinnern: true,
})
const INHABERIN = { uid: 'inhaberin', email: 'chefin@kornblume.test', bestaetigt: true }
const HELFER = { uid: 'helfer', email: 'helfer@kornblume.test', bestaetigt: true }

const dateien = new Set<string>()
const ablage: Ablage = {
  lade: async () => null,
  liste: async (ordner) => [...dateien].filter((p) => p.startsWith(`${ordner}/`)).map((pfad) => ({ pfad, id: pfad, angelegt: 0 })),
  speichere: async () => false,
  loesche: async (pfad) => { dateien.delete(pfad) },
}

beforeAll(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Nur gegen den Emulator: npm run test:emulator')
  app = initializeApp({ projectId: PROJEKT }, 'loeschen-test')
  db = getFirestore(app)
})
afterAll(async () => { await deleteApp(app) })

beforeEach(async () => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJEKT}/databases/(default)/documents`, { method: 'DELETE' })
  dateien.clear()
  const e = await legeBaeckereiAn(db, INHABERIN.uid, { name: 'Backstube Kornblume', ort: 'Linz', slug: 'kornblume', sprache: 'de' }, FR_27, INHABERIN.email)
  if (!e.ok) throw new Error(e.grund)
  id = e.baeckereiId
  await db.doc(`baeckereien/${id}/produkte/semmel`).set({ name: 'Kaisersemmel', preis: 0.6 })
  await db.doc(`baeckereiSeiten/${id}`).set({
    name: 'Backstube Kornblume', slug: 'kornblume', einstellungen: EINSTELLUNGEN, kontakt: IMPRESSUM,
    produkte: [{ id: 'semmel', name: 'Kaisersemmel', notiz: '', preis: 0.6, form: 'semmel', kontingent: 50, allergene: ['A'] }],
  })
  // Ein Mitglied, eine offene Einladung, eine Bestellung, ein bestätigtes Abo, Logo und Foto.
  const l = await ladeEin(db, INHABERIN, { baeckereiId: id, email: HELFER.email, rolle: 'mitarbeit', rechte: ['bestellungen'] }, { url: URL, token: () => 'helfer-schluessel' })
  if (!l.ok) throw new Error(l.grund)
  await nimmAn(db, HELFER, 'helfer-schluessel')
  await ladeEin(db, INHABERIN, { baeckereiId: id, email: 'offen@kornblume.test', rolle: 'mitarbeit', rechte: [] }, { url: URL, token: () => 'offener-schluessel' })
  await bestelle(db, { slug: 'kornblume', liefertag: '2026-11-28', korb: { semmel: 2 }, daten: daten('bert@beispiel.at', false), sprache: 'de' }, am)
  const mitAbo = await bestelle(db, { slug: 'kornblume', liefertag: '2026-11-28', korb: { semmel: 3 }, daten: daten('anna@beispiel.at', true), sprache: 'de' }, am)
  if (!mitAbo.ok || !mitAbo.abo) throw new Error('abo')
  await aendereAbo(db, mitAbo.abo.id, mitAbo.abo.token, { art: 'bestaetigen' }, am)
  dateien.add(`logos/${id}/logo.webp`).add(`fotos/${id}/0.jpg`).add('fotos/andere/0.jpg')
  await db.collection('mail').get().then((m) => Promise.all(m.docs.map((d) => d.ref.delete())))
})

const anzahl = async (sammlung: string) => (await db.collection(sammlung).where('baeckereiId', '==', id).get()).size

describe('Bäckerei löschen', () => {
  it('nur Inhaber:innen, und nur mit der richtigen Adresse als Bestätigung', async () => {
    expect(await loescheBaeckerei(db, ablage, { uid: 'helfer' }, { baeckereiId: id, slug: 'kornblume' }, FR_27)).toEqual({ ok: false, grund: 'nicht-erlaubt' })
    expect(await loescheBaeckerei(db, ablage, { uid: 'inhaberin' }, { baeckereiId: id, slug: 'kornblum' }, FR_27)).toEqual({ ok: false, grund: 'bestaetigung-falsch' })
    expect(await loescheBaeckerei(db, ablage, { uid: 'inhaberin' }, { baeckereiId: id }, FR_27)).toEqual({ ok: false, grund: 'eingabe-ungueltig' })
    expect((await db.doc(`baeckereien/${id}`).get()).data()).not.toHaveProperty('geloescht')
    expect(await anzahl('bestellungen')).toBe(2)
  })

  it('löscht alles, was dazugehört, und sagt der Kundschaft Bescheid', async () => {
    expect(await loescheBaeckerei(db, ablage, { uid: 'inhaberin' }, { baeckereiId: id, slug: 'kornblume' }, FR_27)).toEqual({ ok: true })
    expect((await db.doc(`baeckereien/${id}`).get()).exists).toBe(false)
    expect((await db.doc(`baeckereiSeiten/${id}`).get()).exists).toBe(false)
    expect((await db.doc('subdomains/kornblume').get()).exists).toBe(false)
    for (const s of ['bestellungen', 'abos', 'belegung', 'einladungen']) expect(await anzahl(s)).toBe(0)
    expect((await db.collection(`baeckereien/${id}/team`).get()).size).toBe(0)
    expect((await db.collection(`baeckereien/${id}/produkte`).get()).size).toBe(0)
    expect((await db.doc('konten/inhaberin').get()).data()?.baeckereien).toEqual({})
    expect((await db.doc('konten/helfer').get()).data()?.baeckereien).toEqual({})
    expect([...dateien]).toEqual(['fotos/andere/0.jpg'])

    const mails = (await db.collection('mail').get()).docs.map((d) => d.data())
    expect(mails.filter((m) => m.message.subject.startsWith('Storniert')).map((m) => m.to).sort()).toEqual(['anna@beispiel.at', 'bert@beispiel.at'])
    expect(mails.some((m) => m.to === 'anna@beispiel.at' && m.message.text.includes('nimmt keine Bestellungen über Semmelpost mehr an'))).toBe(true)
    // Danach nimmt die Adresse keine Bestellung mehr an.
    expect(await bestelle(db, { slug: 'kornblume', liefertag: '2026-11-28', korb: { semmel: 1 }, daten: daten('c@beispiel.at', false), sprache: 'de' }, am)).toMatchObject({ ok: false })
  })

  it('löscht auch die Firmen und sagt ihnen Bescheid', async () => {
    const f = await speichereFirma(db, 'inhaberin', { baeckereiId: id, firma: {
      name: 'Hotel Probe', uid: '', ansprechperson: '', email: 'hotel@beispiel.test', telefon: '', rechnungsadresse: '',
      orte: [{ id: 'kueche', name: 'Küche', strasse: 'Hauptplatz', hausnummer: '5', stock: '', plz: '4020', zeit: '5:30', hinweis: '' }],
      preise: [{ produktId: 'semmel', preis: 0.4, hoechstens: null }], liefertage: [6], bestellschluss: { tageVorher: 1, uhrzeit: '18:00' }, sprache: 'de', aktiv: true,
    } }, am)
    if (!f.ok || !f.link) throw new Error('firma')
    const schluessel = f.link.split('?k=')[1]
    const eingabe = { ort: 'kueche', liefertag: '2026-11-28', korb: { semmel: 40 }, hinweis: '' }
    expect(await bestelleAlsFirma(db, f.id, schluessel, eingabe, am)).toMatchObject({ ok: true })
    expect(await speichereDauer(db, { schluessel }, { id: f.id, dauer: { plan: { kueche: { 6: { semmel: 10 } } }, pause: null } }, am)).toMatchObject({ ok: true })
    expect(await anzahl('bestellungen')).toBeGreaterThan(5)
    expect(await loescheBaeckerei(db, ablage, { uid: 'inhaberin' }, { baeckereiId: id, slug: 'kornblume' }, FR_27)).toEqual({ ok: true })
    expect(await anzahl('firmen')).toBe(0)
    const anFirma = (await db.collection('mail').where('to', '==', 'hotel@beispiel.test').get()).docs.map((d) => d.data().message.text as string)
    expect(anFirma.some((t) => t.includes('Euer Bestell-Link funktioniert deshalb nicht mehr'))).toBe(true)
    // Ein Storno für das einzeln Bestellte, aber keines für jeden Samstag aus der Dauerbestellung.
    expect(anFirma.filter((t) => t.includes('Sie kommt nicht auf die Rechnung'))).toHaveLength(1)
    expect(await anzahl('bestellungen')).toBe(0)
    expect(await bestelleAlsFirma(db, f.id, schluessel, eingabe, am)).toEqual({ ok: false, grund: 'nicht-gefunden' })
  })

  it('eine markierte Bäckerei verliert ihre Seite auch über den Spiegel', async () => {
    await db.doc(`baeckereien/${id}`).update({ geloescht: true })
    expect(await spiegeleSeite(db, id)).toBe('entfernt')
    expect((await db.doc(`baeckereiSeiten/${id}`).get()).exists).toBe(false)
  })
})

describe('Konto löschen', () => {
  it('die letzte Inhaberin muss erst die Bäckerei löschen oder abgeben', async () => {
    expect(await loescheKonto(db, INHABERIN)).toEqual({ ok: false, grund: 'letzte-inhaberin' })
    expect((await db.doc(`baeckereien/${id}`).get()).data()?.mitglieder).toHaveProperty('inhaberin')
  })

  it('ein Mitglied verlässt jede Bäckerei, und sein Eintrag geht', async () => {
    expect(await loescheKonto(db, HELFER)).toEqual({ ok: true })
    expect((await db.doc(`baeckereien/${id}`).get()).data()?.mitglieder).not.toHaveProperty('helfer')
    expect((await db.doc(`baeckereien/${id}/team/helfer`).get()).exists).toBe(false)
    expect((await db.doc('konten/helfer').get()).exists).toBe(false)
  })

  it('nach dem Löschen der Bäckerei geht auch das Konto der Inhaberin', async () => {
    await loescheBaeckerei(db, ablage, { uid: 'inhaberin' }, { baeckereiId: id, slug: 'kornblume' }, FR_27)
    expect(await loescheKonto(db, INHABERIN)).toEqual({ ok: true })
    expect((await db.doc('konten/inhaberin').get()).exists).toBe(false)
  })
})
