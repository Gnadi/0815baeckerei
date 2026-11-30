import { deleteApp, initializeApp, type App } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { aendereAbo, fuehreAboAus, fuehreAbosAus, sieheAbo } from '../../functions/src/abo'
import { legeBaeckereiAn } from '../../functions/src/anlegen'
import { bestelle } from '../../functions/src/bestellung'

// Abos gegen den Firestore-Emulator (npm run test:emulator). Die Bäckerei liefert täglich,
// Bestellschluss am Vortag 18:00, vier Liefertage im Voraus. Zeitleiste (Wiener Zeit):
// Fr 27.11. 11:00 erste Bestellung für Sa 28.11. mit Abo → Di 1.12. 11:00 ist Sa 5.12. bestellbar.
const PROJEKT = 'demo-semmelpost'
const FR_27 = new Date(Date.UTC(2026, 10, 27, 10, 0))
const DI_1 = new Date(Date.UTC(2026, 11, 1, 10, 0))
const DI_8 = new Date(Date.UTC(2026, 11, 8, 10, 0))
const URL = (slug: string) => `https://${slug}.semmelpost.test`

let app: App
let db: Firestore
let baeckereiId: string

const EINSTELLUNGEN = {
  liefertage: [0, 1, 2, 3, 4, 5, 6], bestellschluss: { tageVorher: 1, uhrzeit: '18:00' }, backbeginn: '3:00',
  zeitfenster: ['6:30', '7:00'], fensterMinuten: 30, liefergebuehr: 2, gratisAb: 20, kapazitaet: 3,
  kartenzahlung: false, liefergebiet: { plz: ['4020'], strassen: [] }, vorausTage: 4,
}
const daten = (email = 'anna@beispiel.at', abo = true) => ({
  name: 'Anna Probe', email, telefon: '', strasse: 'Hauptstraße', hausnummer: '3', stock: '', plz: '4020', hinweis: '', zeit: '7:00', zahlung: 'bar', abo, erinnern: true,
})
const am = (jetzt: Date) => ({ url: URL, jetzt })

async function leeren() {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJEKT}/databases/(default)/documents`, { method: 'DELETE' })
}

beforeAll(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Nur gegen den Emulator: npm run test:emulator')
  app = initializeApp({ projectId: PROJEKT }, 'abo-test')
  db = getFirestore(app)
})
afterAll(async () => { await deleteApp(app) })

/** Bestellt am Freitag für Samstag mit Abo und gibt Abo-ID und -Schlüssel zurück. */
async function mitAbo(korb: Record<string, number> = { semmel: 3 }) {
  const e = await bestelle(db, { slug: 'kornblume', liefertag: '2026-11-28', korb, daten: daten(), sprache: 'de' }, am(FR_27))
  if (!e.ok || !e.abo) throw new Error(e.ok ? 'kein Abo' : e.grund)
  return e.abo
}

const aboBestellungen = async (id: string) =>
  (await db.collection('bestellungen').where('aboId', '==', id).get()).docs.map((d) => d.data()).sort((a, b) => a.liefertag.localeCompare(b.liefertag))
const betreffe = async () => (await db.collection('mail').where('to', '==', 'anna@beispiel.at').get()).docs.map((d) => d.data().message.subject as string)
/** Alle Abo-Schlüssel aus den E-Mails an Anna – in keiner bestimmten Reihenfolge. */
const aboSchluesselAusMails = async () => {
  const mails = (await db.collection('mail').where('to', '==', 'anna@beispiel.at').get()).docs.map((d) => d.data().message.text as string)
  return mails.flatMap((t) => t.match(/\/abo\/[^?\s]+\?k=[\w-]+/g) ?? []).map((l) => new URLSearchParams(l.split('?')[1]).get('k')!)
}

beforeEach(async () => {
  await leeren()
  const e = await legeBaeckereiAn(db, 'inhaber', { name: 'Backstube Kornblume', ort: 'Linz', slug: 'kornblume', sprache: 'de' })
  if (!e.ok) throw new Error(e.grund)
  baeckereiId = e.baeckereiId
  await db.doc(`baeckereiSeiten/${baeckereiId}`).set({
    name: 'Backstube Kornblume', slug: 'kornblume', einstellungen: EINSTELLUNGEN,
    produkte: [
      { id: 'semmel', name: 'Kaisersemmel', notiz: '', preis: 0.6, form: 'semmel', kontingent: 5, allergene: ['A'] },
      { id: 'brot', name: 'Bauernbrot', notiz: '', preis: 4.9, form: 'laib', kontingent: 10, allergene: ['A'] },
    ],
  })
})

describe('Abo anlegen', () => {
  it('beim Bestellen, mit Link in der Bestätigung', async () => {
    const abo = await mitAbo()
    const a = (await db.doc(`abos/${abo.id}`).get()).data()!
    expect(a).toMatchObject({ baeckereiId, wochentag: 6, status: 'aktiv', letzterTag: '2026-11-28', korb: { semmel: 3 }, zeit: '7:00' })
    expect(a.zugangHashes).toHaveLength(1)
    const [erste] = await aboBestellungen(abo.id)
    expect(erste).toMatchObject({ liefertag: '2026-11-28', abo: true })
    const text = (await db.collection('mail').where('to', '==', 'anna@beispiel.at').get()).docs[0].data().message.text
    expect(text).toContain(`https://kornblume.semmelpost.test/abo/${abo.id}?k=${abo.token}`)
    // Wer ein Abo hat, braucht kein „Wieder bestellen“.
    expect(text).not.toContain('?wieder=')
  })

  it('ein Abo pro E-Mail und Wochentag', async () => {
    await mitAbo()
    const zweites = await bestelle(db, { slug: 'kornblume', liefertag: '2026-11-28', korb: { brot: 1 }, daten: daten(), sprache: 'de' }, am(FR_27))
    expect(zweites).toEqual({ ok: false, grund: 'abo-schon-da' })
    const sonntag = await bestelle(db, { slug: 'kornblume', liefertag: '2026-11-29', korb: { brot: 1 }, daten: daten(), sprache: 'de' }, am(FR_27))
    expect(sonntag.ok).toBe(true)
  })
})

describe('Abo ausführen', () => {
  it('legt die nächste Bestellung an, sobald der Tag bestellbar ist – einmal', async () => {
    const abo = await mitAbo()
    expect(await fuehreAboAus(db, abo.id, am(FR_27))).toBe('nichts')
    expect(await fuehreAboAus(db, abo.id, am(DI_1))).toBe('angelegt')
    expect(await fuehreAboAus(db, abo.id, am(DI_1))).toBe('nichts')
    const liste = await aboBestellungen(abo.id)
    expect(liste.map((b) => b.liefertag)).toEqual(['2026-11-28', '2026-12-05'])
    expect(liste[1]).toMatchObject({ status: 'neu', zeit: '7:00', positionen: [{ id: 'semmel', menge: 3 }], erinnern: true })
    expect((await betreffe()).some((b) => b.startsWith('Aus deinem Abo'))).toBe(true)
    expect((await db.doc(`belegung/${baeckereiId}_2026-12-05`).get()).data()).toMatchObject({ bestellungen: 1, stueck: { semmel: 3 } })
  })

  it('jede Abo-E-Mail bringt einen frischen, gültigen Link', async () => {
    const abo = await mitAbo()
    await fuehreAboAus(db, abo.id, am(DI_1))
    const schluessel = await aboSchluesselAusMails()
    expect(schluessel).toHaveLength(2)
    const frisch = schluessel.find((k) => k !== abo.token)!
    expect(frisch).toBeDefined()
    expect(await sieheAbo(db, abo.id, frisch, DI_1)).not.toBeNull()
    expect(await sieheAbo(db, abo.id, abo.token, DI_1)).not.toBeNull()
    expect(await sieheAbo(db, abo.id, 'falsch', DI_1)).toBeNull()
  })

  it('kürzt, wenn zu wenig da ist, und fällt aus, wenn nichts mehr geht', async () => {
    const abo = await mitAbo()
    await db.doc(`belegung/${baeckereiId}_2026-12-05`).set({ bestellungen: 1, stueck: { semmel: 4 } })
    expect(await fuehreAboAus(db, abo.id, am(DI_1))).toBe('gekuerzt')
    expect((await aboBestellungen(abo.id))[1].positionen).toEqual([{ id: 'semmel', name: 'Kaisersemmel', preis: 0.6, menge: 1 }])

    await db.doc(`belegung/${baeckereiId}_2026-12-12`).set({ bestellungen: 3, stueck: {} })
    expect(await fuehreAboAus(db, abo.id, am(DI_8))).toBe('ausgefallen')
    expect((await betreffe()).some((b) => b.startsWith('Diesmal ohne Lieferung'))).toBe(true)
    expect((await db.doc(`abos/${abo.id}`).get()).data()?.letzterTag).toBe('2026-12-12')
  })

  it('an einem Schließtag fällt das Abo mit E-Mail aus und läuft danach weiter', async () => {
    const abo = await mitAbo()
    await db.doc(`baeckereiSeiten/${baeckereiId}`).update({ einstellungen: { ...EINSTELLUNGEN, geschlossen: [{ von: '2026-12-04', bis: '2026-12-06' }] } })
    expect(await fuehreAboAus(db, abo.id, am(DI_1))).toBe('geschlossen')
    expect((await db.doc(`abos/${abo.id}`).get()).data()?.letzterTag).toBe('2026-12-05')
    expect((await aboBestellungen(abo.id)).map((b) => b.liefertag)).toEqual(['2026-11-28'])
    expect((await betreffe()).some((b) => b.startsWith('Diesmal ohne Lieferung'))).toBe(true)
    expect(await fuehreAboAus(db, abo.id, am(DI_8))).toBe('angelegt')
    expect((await aboBestellungen(abo.id)).map((b) => b.liefertag)).toEqual(['2026-11-28', '2026-12-12'])
  })

  it('fuehreAbosAus geht alle laufenden Abos durch', async () => {
    await mitAbo()
    expect(await fuehreAbosAus(db, am(DI_1))).toMatchObject({ angelegt: 1 })
    // Gleich danach ist nichts mehr fällig: kein zweiter Durchlauf legt etwas an.
    expect(await fuehreAbosAus(db, am(DI_1))).toMatchObject({ angelegt: 0, nichts: 1 })
    expect((await db.collection('bestellungen').where('ausAbo', '==', true).get()).size).toBe(1)
  })
})

describe('Abo verwalten', () => {
  it('pausieren überspringt Tage, storniert offene Bestellungen darin und läuft danach weiter', async () => {
    const abo = await mitAbo()
    await fuehreAboAus(db, abo.id, am(DI_1))
    expect(await aendereAbo(db, abo.id, abo.token, { art: 'pausieren', bis: '2026-12-12' }, am(DI_1))).toEqual({ ok: true })
    const liste = await aboBestellungen(abo.id)
    expect(liste.find((b) => b.liefertag === '2026-12-05')?.status).toBe('storniert')
    expect((await db.doc(`belegung/${baeckereiId}_2026-12-05`).get()).data()?.bestellungen).toBe(0)

    expect(await fuehreAboAus(db, abo.id, am(DI_8))).toBe('pausiert')
    const DI_15 = new Date(Date.UTC(2026, 11, 15, 10, 0))
    expect(await fuehreAboAus(db, abo.id, am(DI_15))).toBe('angelegt')
    expect((await db.doc(`abos/${abo.id}`).get()).data()).toMatchObject({ status: 'aktiv', pausiertBis: null, letzterTag: '2026-12-19' })
  })

  it('ändern gilt für die nächste Bestellung', async () => {
    const abo = await mitAbo()
    expect(await aendereAbo(db, abo.id, abo.token, { art: 'aendern', korb: { brot: 1, semmel: 2 }, zeit: '6:30', hinweis: 'Bitte läuten', erinnern: false }, am(FR_27))).toEqual({ ok: true })
    expect(await aendereAbo(db, abo.id, abo.token, { art: 'aendern', korb: { torte: 1 }, zeit: '6:30', hinweis: '', erinnern: true }, am(FR_27))).toEqual({ ok: false, grund: 'produkt-fehlt' })
    expect(await aendereAbo(db, abo.id, abo.token, { art: 'aendern', korb: { brot: 1 }, zeit: '5:00', hinweis: '', erinnern: true }, am(FR_27))).toEqual({ ok: false, grund: 'zeit-ungueltig' })
    await fuehreAboAus(db, abo.id, am(DI_1))
    const naechste = (await aboBestellungen(abo.id))[1]
    expect(naechste).toMatchObject({ zeit: '6:30', hinweis: 'Bitte läuten', erinnern: false })
    expect(naechste.positionen.map((p: { id: string }) => p.id).sort()).toEqual(['brot', 'semmel'])
  })

  it('die Bestellung, mit der das Abo entstand, bleibt beim Kündigen', async () => {
    const abo = await mitAbo()
    expect(await aendereAbo(db, abo.id, abo.token, { art: 'kuendigen' }, am(FR_27))).toEqual({ ok: true })
    expect((await aboBestellungen(abo.id))[0]).toMatchObject({ liefertag: '2026-11-28', status: 'neu', ausAbo: false })
  })

  it('kündigen beendet das Abo und storniert, was es angelegt hat und noch offen ist', async () => {
    const abo = await mitAbo()
    await fuehreAboAus(db, abo.id, am(DI_1))
    expect(await aendereAbo(db, abo.id, abo.token, { art: 'kuendigen' }, am(DI_1))).toEqual({ ok: true })
    expect((await aboBestellungen(abo.id)).find((b) => b.liefertag === '2026-12-05')?.status).toBe('storniert')
    expect(await fuehreAboAus(db, abo.id, am(DI_8))).toBe('nichts')
    expect(await aendereAbo(db, abo.id, abo.token, { art: 'fortsetzen' }, am(DI_8))).toEqual({ ok: false, grund: 'gekuendigt' })
    const neu = await bestelle(db, { slug: 'kornblume', liefertag: '2026-12-12', korb: { brot: 1 }, daten: daten(), sprache: 'de' }, am(DI_8))
    expect(neu.ok).toBe(true)
  })

  it('ohne Schlüssel geht nichts; Unsinn wird abgelehnt', async () => {
    const abo = await mitAbo()
    expect(await aendereAbo(db, abo.id, 'falsch', { art: 'kuendigen' }, am(FR_27))).toEqual({ ok: false, grund: 'nicht-gefunden' })
    expect(await aendereAbo(db, abo.id, abo.token, { art: 'pausieren', bis: '2025-01-01' }, am(FR_27))).toEqual({ ok: false, grund: 'eingabe-ungueltig' })
    expect(await aendereAbo(db, abo.id, abo.token, { art: 'zaubern' }, am(FR_27))).toEqual({ ok: false, grund: 'eingabe-ungueltig' })
  })

  it('die Ansicht zeigt kommende Bestellungen', async () => {
    const abo = await mitAbo()
    await fuehreAboAus(db, abo.id, am(DI_1))
    const a = await sieheAbo(db, abo.id, abo.token, DI_1)
    expect(a).toMatchObject({ wochentag: 6, status: 'aktiv', zeit: '7:00' })
    expect(a?.kommende.map((k) => k.liefertag)).toEqual(['2026-12-05'])
    expect(a).not.toHaveProperty('zugangHashes')
  })
})
