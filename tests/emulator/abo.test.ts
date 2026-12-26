import { deleteApp, initializeApp, type App } from 'firebase-admin/app'
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { aendereAbo, aendereAboAlsBaeckerei, fuehreAboAus, fuehreAbosAus, sieheAbo } from '../../functions/src/abo'
import { raeumeAuf } from '../../functions/src/aufraeumen'
import { legeBaeckereiAn } from '../../functions/src/anlegen'
import { bestelle } from '../../functions/src/bestellung'
import { IMPRESSUM } from './impressum'
import { MAX_ABO_SCHLUESSEL } from '../../src/shared/abo'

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

/**
 * Bestellt am Freitag für Samstag mit Abo und gibt Abo-ID und -Schlüssel zurück. Bestätigt das Abo gleich
 * über den Link aus der E-Mail (Double-Opt-In), außer `bestaetigen` ist false.
 */
async function mitAbo(korb: Record<string, number> = { semmel: 3 }, bestaetigen = true) {
  const e = await bestelle(db, { slug: 'kornblume', liefertag: '2026-11-28', korb, daten: daten(), sprache: 'de' }, am(FR_27))
  if (!e.ok || !e.abo) throw new Error(e.ok ? 'kein Abo' : e.grund)
  if (bestaetigen) {
    const b = await aendereAbo(db, e.abo.id, e.abo.token, { art: 'bestaetigen' }, am(FR_27))
    if (!b.ok) throw new Error(b.grund)
  }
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
    name: 'Backstube Kornblume', slug: 'kornblume', einstellungen: EINSTELLUNGEN, kontakt: IMPRESSUM,
    produkte: [
      { id: 'semmel', name: 'Kaisersemmel', notiz: '', preis: 0.6, form: 'semmel', kontingent: 5, allergene: ['A'] },
      { id: 'brot', name: 'Bauernbrot', notiz: '', preis: 4.9, form: 'laib', kontingent: 10, allergene: ['A'] },
    ],
  })
})

describe('Abo anlegen', () => {
  it('beim Bestellen, mit Link in der Bestätigung – erst unbestätigt', async () => {
    const abo = await mitAbo({ semmel: 3 }, false)
    const a = (await db.doc(`abos/${abo.id}`).get()).data()!
    expect(a).toMatchObject({ baeckereiId, wochentag: 6, status: 'unbestaetigt', letzterTag: '2026-11-28', korb: { semmel: 3 }, zeit: '7:00' })
    expect(a.verfaelltAm.toDate()).toEqual(new Date(FR_27.getTime() + 7 * 86_400_000))
    expect(a.zugangHashes).toHaveLength(1)
    const [erste] = await aboBestellungen(abo.id)
    expect(erste).toMatchObject({ liefertag: '2026-11-28', abo: true })
    const text = (await db.collection('mail').where('to', '==', 'anna@beispiel.at').get()).docs[0].data().message.text
    expect(text).toContain(`https://kornblume.semmelpost.test/abo/${abo.id}?k=${abo.token}`)
    expect(text).toContain('startet erst, wenn du es bestätigst')
    // Wer ein Abo hat, braucht kein „Wieder bestellen“.
    expect(text).not.toContain('?wieder=')
  })

  it('ein unbestätigtes Abo liefert nichts und lässt sich nur bestätigen oder kündigen', async () => {
    const abo = await mitAbo({ semmel: 3 }, false)
    expect(await fuehreAboAus(db, abo.id, am(DI_1))).toBe('nichts')
    expect(await fuehreAbosAus(db, am(DI_1))).toMatchObject({ angelegt: 0 })
    expect(await aendereAbo(db, abo.id, abo.token, { art: 'pausieren', bis: '2026-12-12' }, am(FR_27))).toEqual({ ok: false, grund: 'unbestaetigt' })
    expect(await aendereAbo(db, abo.id, abo.token, { art: 'bestaetigen' }, am(FR_27))).toEqual({ ok: true })
    expect((await db.doc(`abos/${abo.id}`).get()).data()).toMatchObject({ status: 'aktiv', verfaelltAm: null })
    expect((await betreffe()).filter((b) => b === 'Dein Abo bei Backstube Kornblume')).toHaveLength(1)
    // Ein zweiter Klick auf den Link ändert nichts und schickt keine weitere E-Mail.
    expect(await aendereAbo(db, abo.id, abo.token, { art: 'bestaetigen' }, am(FR_27))).toEqual({ ok: true })
    expect((await betreffe()).filter((b) => b === 'Dein Abo bei Backstube Kornblume')).toHaveLength(1)
    expect(await fuehreAboAus(db, abo.id, am(DI_1))).toBe('angelegt')
  })

  it('unbestätigte Abos blockieren kein neues und verfallen nach sieben Tagen', async () => {
    const erstes = await mitAbo({ semmel: 3 }, false)
    // Wer eine fremde Adresse eintippt, soll das echte Abo dieser Person nicht verhindern können.
    const zweites = await bestelle(db, { slug: 'kornblume', liefertag: '2026-11-28', korb: { brot: 1 }, daten: daten(), sprache: 'de' }, am(FR_27))
    if (!zweites.ok || !zweites.abo) throw new Error('zweites Abo')
    expect(await aendereAbo(db, zweites.abo.id, zweites.abo.token, { art: 'bestaetigen' }, am(FR_27))).toEqual({ ok: true })
    // Jetzt läuft eines – das erste lässt sich nicht mehr dazu bestätigen.
    expect(await aendereAbo(db, erstes.id, erstes.token, { art: 'bestaetigen' }, am(FR_27))).toEqual({ ok: false, grund: 'abo-schon-da' })
    expect(await raeumeAuf(db, new Date(FR_27.getTime() + 6 * 86_400_000))).toMatchObject({ unbestaetigt: 0 })
    expect(await raeumeAuf(db, new Date(FR_27.getTime() + 7 * 86_400_000))).toMatchObject({ unbestaetigt: 1 })
    expect((await db.doc(`abos/${erstes.id}`).get()).exists).toBe(false)
    expect((await db.doc(`abos/${zweites.abo.id}`).get()).exists).toBe(true)
  })

  it('von der Bäckerei bestätigt, nicht über den Login', async () => {
    const abo = await mitAbo({ semmel: 3 }, false)
    expect(await aendereAboAlsBaeckerei(db, 'inhaber', abo.id, { art: 'bestaetigen' }, am(FR_27))).toEqual({ ok: false, grund: 'eingabe-ungueltig' })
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
    // Bestellung, Bestätigung des Abos, Bestellung aus dem Abo.
    expect(schluessel).toHaveLength(3)
    const frisch = schluessel.find((k) => k !== abo.token)!
    expect(frisch).toBeDefined()
    expect(await sieheAbo(db, abo.id, frisch, DI_1)).not.toBeNull()
    expect(await sieheAbo(db, abo.id, abo.token, DI_1)).not.toBeNull()
    expect(await sieheAbo(db, abo.id, 'falsch', DI_1)).toBeNull()
  })

  it('behält nur die letzten zehn Links: der elfte macht den ältesten ungültig', async () => {
    const abo = await mitAbo()
    // Anlegen und Bestätigen brachten zwei Links; jede Aktion bringt einen weiteren.
    for (let i = 0; i < MAX_ABO_SCHLUESSEL - 1; i++) {
      const art = i % 2 === 0 ? { art: 'pausieren' as const, bis: '2026-12-12' } : { art: 'fortsetzen' as const }
      expect(await aendereAbo(db, abo.id, abo.token, art, am(DI_1)), `Aktion ${i + 1}`).toEqual({ ok: true })
    }
    const d = (await db.doc(`abos/${abo.id}`).get()).data()!
    expect(d.zugangHashes).toHaveLength(MAX_ABO_SCHLUESSEL)
    expect(await sieheAbo(db, abo.id, abo.token, DI_1)).toBeNull()
    // Die übrigen Links aus den E-Mails gelten noch.
    const gueltig = await Promise.all((await aboSchluesselAusMails()).filter((k) => k !== abo.token).map((k) => sieheAbo(db, abo.id, k, DI_1)))
    expect(gueltig.filter((a) => a !== null)).toHaveLength(MAX_ABO_SCHLUESSEL)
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

  it('fällt ein Abo ohne E-Mail aus, bekommt die Bäckerei Bescheid', async () => {
    const abo = await mitAbo()
    await db.doc(`abos/${abo.id}`).update({ 'kunde.email': '', 'kunde.telefon': '0732 12345' })
    await db.doc(`baeckereien/${baeckereiId}`).update({ benachrichtigung: { bestellungen: true, email: 'backstube@kornblume.test' } })
    await db.doc(`belegung/${baeckereiId}_2026-12-05`).set({ bestellungen: 3, stueck: {} })
    expect(await fuehreAboAus(db, abo.id, am(DI_1))).toBe('ausgefallen')
    expect((await db.doc(`abos/${abo.id}`).get()).data()).toMatchObject({ letzterTag: '2026-12-05', letzterAusfall: '2026-12-05' })
    const mails = (await db.collection('mail').where('to', '==', 'backstube@kornblume.test').get()).docs.map((d) => d.data().message)
    const ausfall = mails.find((m) => m.subject.startsWith('Abo fällt aus: Anna Probe'))
    expect(ausfall?.text).toContain('0732 12345')
    expect(ausfall?.text).toContain('https://kornblume.semmelpost.test/verwaltung/bestellungen?tag=2026-12-05')
  })

  it('endet eine Pause an einem Schließtag, ist das Abo danach wieder aktiv', async () => {
    const abo = await mitAbo()
    expect(await aendereAbo(db, abo.id, abo.token, { art: 'pausieren', bis: '2026-12-05' }, am(FR_27))).toEqual({ ok: true })
    await db.doc(`baeckereiSeiten/${baeckereiId}`).update({ einstellungen: { ...EINSTELLUNGEN, geschlossen: [{ von: '2026-12-12', bis: '2026-12-12' }] } })
    expect(await fuehreAboAus(db, abo.id, am(DI_1))).toBe('pausiert')
    expect(await fuehreAboAus(db, abo.id, am(DI_8))).toBe('geschlossen')
    expect((await db.doc(`abos/${abo.id}`).get()).data()).toMatchObject({ status: 'aktiv', pausiertBis: null, letzterTag: '2026-12-12' })
  })

  it('fuehreAbosAus geht alle laufenden Abos durch', async () => {
    await mitAbo()
    expect(await fuehreAbosAus(db, am(DI_1))).toMatchObject({ angelegt: 1 })
    // Gleich danach ist nichts mehr fällig: kein zweiter Durchlauf legt etwas an.
    expect(await fuehreAbosAus(db, am(DI_1))).toMatchObject({ angelegt: 0 })
    expect((await db.collection('bestellungen').where('ausAbo', '==', true).get()).size).toBe(1)
  })

  it('liest ein Abo erst wieder, wenn sein nächster Tag bestellbar wird', async () => {
    const abo = await mitAbo()
    await fuehreAbosAus(db, am(DI_1))
    // Nächster Samstag 12.12.; vier Liefertage davor ist der 8.12., Bestellschluss Montag 18:00 in Wien.
    expect((await db.doc(`abos/${abo.id}`).get()).data()?.pruefenAb).toBe('2026-12-07T18:00')
    expect(await fuehreAbosAus(db, am(new Date(Date.UTC(2026, 11, 7, 16, 59))))).toEqual(expect.objectContaining({ angelegt: 0, nichts: 0 }))
    expect(await fuehreAbosAus(db, am(new Date(Date.UTC(2026, 11, 7, 17, 0))))).toMatchObject({ angelegt: 1 })
    expect((await db.doc(`abos/${abo.id}`).get()).data()).toMatchObject({ letzterTag: '2026-12-12', pruefenAb: '2026-12-14T18:00' })
  })

  it('Abos ohne pruefenAb nimmt die nächtliche Vollprüfung mit und trägt es ein', async () => {
    const abo = await mitAbo()
    await fuehreAbosAus(db, am(DI_1))
    await db.doc(`abos/${abo.id}`).update({ pruefenAb: FieldValue.delete() })
    expect(await fuehreAbosAus(db, am(DI_8))).toMatchObject({ angelegt: 0 })
    expect(await fuehreAbosAus(db, am(DI_8), true)).toMatchObject({ angelegt: 1 })
    // Um 3 Uhr Wiener Zeit läuft die Vollprüfung von selbst.
    await db.doc(`abos/${abo.id}`).update({ pruefenAb: FieldValue.delete() })
    expect(await fuehreAbosAus(db, am(new Date(Date.UTC(2026, 11, 9, 2, 5))))).toMatchObject({ nichts: 1 })
    expect((await db.doc(`abos/${abo.id}`).get()).data()?.pruefenAb).toBe('2026-12-14T18:00')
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

  it('fortsetzen legt Tage wieder an, die das Pausieren storniert hat – nicht die selbst stornierten', async () => {
    const abo = await mitAbo()
    await fuehreAboAus(db, abo.id, am(DI_1))
    expect(await aendereAbo(db, abo.id, abo.token, { art: 'pausieren', bis: '2026-12-12' }, am(DI_1))).toEqual({ ok: true })
    expect(await aendereAbo(db, abo.id, abo.token, { art: 'fortsetzen' }, am(DI_1))).toEqual({ ok: true })
    expect(await fuehreAboAus(db, abo.id, am(DI_1))).toBe('angelegt')
    const fuenfter = (await aboBestellungen(abo.id)).filter((b) => b.liefertag === '2026-12-05')
    expect(fuenfter.map((b) => b.status).sort()).toEqual(['neu', 'storniert'])
    // Noch einmal fortsetzen legt den Tag nicht doppelt an.
    await aendereAbo(db, abo.id, abo.token, { art: 'fortsetzen' }, am(DI_1))
    expect(await fuehreAboAus(db, abo.id, am(DI_1))).toBe('nichts')

    // Storniert die Kundin den Tag selbst über den Link der Bestellung, bleibt er weg.
    const offen = (await db.collection('bestellungen').where('aboId', '==', abo.id).where('liefertag', '==', '2026-12-05').where('status', '==', 'neu').get()).docs[0]
    await offen.ref.update({ status: 'storniert', durchAbo: false })
    await aendereAbo(db, abo.id, abo.token, { art: 'pausieren', bis: '2026-12-06' }, am(DI_1))
    await aendereAbo(db, abo.id, abo.token, { art: 'fortsetzen' }, am(DI_1))
    expect((await db.doc(`abos/${abo.id}`).get()).data()?.letzterTag).toBe('2026-12-05')
  })

  it('liefert die Bäckerei am Wochentag nicht mehr, endet das Abo mit E-Mail', async () => {
    const abo = await mitAbo()
    await db.doc(`baeckereiSeiten/${baeckereiId}`).update({ einstellungen: { ...EINSTELLUNGEN, liefertage: [0, 1, 2, 3, 4, 5] } })
    expect(await fuehreAbosAus(db, am(DI_1))).toMatchObject({ beendet: 1, angelegt: 0 })
    expect((await db.doc(`abos/${abo.id}`).get()).data()).toMatchObject({ status: 'gekuendigt', gekuendigtVon: 'baeckerei' })
    const texte = (await db.collection('mail').where('to', '==', 'anna@beispiel.at').get()).docs.map((d) => d.data().message.text as string)
    expect(texte.some((t) => t.includes('liefert am Samstag nicht mehr'))).toBe(true)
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

  it('ändern behält pausierte Produkte in der bisherigen Menge', async () => {
    const abo = await mitAbo({ semmel: 2, brot: 1 })
    await db.doc(`baeckereiSeiten/${baeckereiId}`).update({
      produkte: [{ id: 'semmel', name: 'Kaisersemmel', notiz: '', preis: 0.6, form: 'semmel', kontingent: 5, allergene: ['A'] }],
    })
    expect(await aendereAbo(db, abo.id, abo.token, { art: 'aendern', korb: { semmel: 2, brot: 1 }, zeit: '6:30', hinweis: '', erinnern: true }, am(FR_27))).toEqual({ ok: true })
    expect((await db.doc(`abos/${abo.id}`).get()).data()).toMatchObject({ korb: { semmel: 2, brot: 1 }, zeit: '6:30' })
    expect(await aendereAbo(db, abo.id, abo.token, { art: 'aendern', korb: { semmel: 2, brot: 2 }, zeit: '6:30', hinweis: '', erinnern: true }, am(FR_27))).toEqual({ ok: false, grund: 'produkt-fehlt' })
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

  it('kündigt die Bäckerei nach dem Bestellschluss, bleibt die schon geschlossene Bestellung', async () => {
    const abo = await mitAbo()
    await fuehreAboAus(db, abo.id, am(DI_1))
    const FR_4_ABEND = new Date(Date.UTC(2026, 11, 4, 18, 0)) // 19:00 in Wien, Schluss für Sa war 18:00
    expect(await aendereAboAlsBaeckerei(db, 'inhaber', abo.id, { art: 'kuendigen' }, am(FR_4_ABEND))).toEqual({ ok: true })
    expect((await aboBestellungen(abo.id)).find((b) => b.liefertag === '2026-12-05')?.status).toBe('neu')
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
