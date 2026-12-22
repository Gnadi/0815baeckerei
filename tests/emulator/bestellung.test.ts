import { deleteApp, initializeApp, type App } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { legeBaeckereiAn } from '../../functions/src/anlegen'
import { aendere, bestelle, erinnere, sieheBestellung, storniere } from '../../functions/src/bestellung'
import { IMPRESSUM } from './impressum'

// Bestellungen gegen den Firestore-Emulator (npm run test:emulator). Die Zeit ist fest:
// Freitag, 27. November 2026, 11:00 in Wien – Samstag ist noch bestellbar (Schluss Fr 18:00).
const PROJEKT = 'demo-semmelpost'
const FREITAG_VORMITTAG = new Date(Date.UTC(2026, 10, 27, 10, 0))
const FREITAG_ABEND = new Date(Date.UTC(2026, 10, 27, 17, 30)) // 18:30 in Wien
const URL = (slug: string) => `https://${slug}.semmelpost.test`

let app: App
let db: Firestore
let baeckereiId: string

const EINSTELLUNGEN = {
  liefertage: [0, 1, 2, 3, 4, 5, 6], bestellschluss: { tageVorher: 1, uhrzeit: '18:00' }, backbeginn: '3:00',
  zeitfenster: ['6:30', '7:00'], fensterMinuten: 30, liefergebuehr: 2, gratisAb: 20, kapazitaet: 3,
  kartenzahlung: false, liefergebiet: { plz: ['4020'], strassen: [] }, vorausTage: 4,
}

const daten = (email = 'anna@beispiel.at') => ({
  name: 'Anna Probe', email, telefon: '', strasse: 'Hauptstraße', hausnummer: '3', stock: '', plz: '4020', hinweis: 'Hund bellt nur', zeit: '7:00', zahlung: 'bar', abo: false,
})
const eingabe = (korb: Record<string, number>, mehr: Record<string, unknown> = {}) => ({ slug: 'kornblume', liefertag: '2026-11-28', korb, daten: daten(), sprache: 'de', ...mehr })
const am = (jetzt: Date) => ({ url: URL, jetzt })

async function leeren() {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJEKT}/databases/(default)/documents`, { method: 'DELETE' })
}

beforeAll(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Nur gegen den Emulator: npm run test:emulator')
  app = initializeApp({ projectId: PROJEKT }, 'bestellung-test')
  db = getFirestore(app)
})
afterAll(async () => { await deleteApp(app) })

beforeEach(async () => {
  await leeren()
  const e = await legeBaeckereiAn(db, 'inhaber', { name: 'Backstube Kornblume', ort: 'Linz', slug: 'kornblume', sprache: 'de' }, new Date(), 'backstube@kornblume.test')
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

const belegung = async () => (await db.doc(`belegung/${baeckereiId}_2026-11-28`).get()).data()

describe('bestelle', () => {
  it('legt Bestellung, Belegung und Bestätigungs-E-Mail an – mit Preisen vom Server', async () => {
    const e = await bestelle(db, eingabe({ semmel: 4, brot: 1 }), am(FREITAG_VORMITTAG))
    expect(e).toMatchObject({ ok: true })
    if (!e.ok) return
    const b = (await db.doc(`bestellungen/${e.id}`).get()).data()!
    expect(b).toMatchObject({ baeckereiId, liefertag: '2026-11-28', status: 'neu', zwischensumme: 7.3, lieferung: 2, gesamt: 9.3, zeit: '7:00', ausserhalbGebiet: false, bestellschluss: '2026-11-27T18:00' })
    expect(b.kunde.email).toBe('anna@beispiel.at')
    expect(b.zugangHash).not.toBe(e.token)
    expect(await belegung()).toMatchObject({ bestellungen: 1, stueck: { semmel: 4, brot: 1 } })

    const mails = await db.collection('mail').get()
    expect(mails.size).toBe(2)
    const an = mails.docs.map((d) => d.data().to).sort()
    expect(an).toEqual(['anna@beispiel.at', 'backstube@kornblume.test'])
    const mail = mails.docs.map((d) => d.data()).find((m) => m.to === 'anna@beispiel.at')!
    expect(mail.to).toBe('anna@beispiel.at')
    expect(mail.message.subject).toContain('Backstube Kornblume')
    expect(mail.message.text).toContain(`https://kornblume.semmelpost.test/bestellung/${e.id}?k=${e.token}`)
    // „Wieder bestellen“: derselbe Schlüssel öffnet den Zettel vorausgefüllt.
    expect(mail.message.text).toContain(`https://kornblume.semmelpost.test/?wieder=${e.id}&k=${e.token}`)
    // Maskierung im HTML: tests/emulator/mail.test.ts.
  })

  it('speichert keine Quelle aus dem Link, auch wenn der Browser eine schickt', async () => {
    const e = await bestelle(db, eingabe({ semmel: 1 }, { quelle: 'flyer' }), am(FREITAG_VORMITTAG))
    if (!e.ok) throw new Error('Bestellung abgelehnt')
    expect((await db.doc(`bestellungen/${e.id}`).get()).data()).not.toHaveProperty('quelle')
  })

  it('markiert Adressen außerhalb des Gebiets, statt abzulehnen', async () => {
    const e = await bestelle(db, eingabe({ semmel: 1 }, { daten: { ...daten(), plz: '1010' } }), am(FREITAG_VORMITTAG))
    if (!e.ok) throw new Error(e.grund)
    expect((await db.doc(`bestellungen/${e.id}`).get()).data()?.ausserhalbGebiet).toBe(true)
  })

  it('nach dem Bestellschluss nicht mehr für den nächsten Tag', async () => {
    expect(await bestelle(db, eingabe({ semmel: 1 }), am(FREITAG_ABEND))).toEqual({ ok: false, grund: 'tag-nicht-bestellbar' })
    expect((await bestelle(db, eingabe({ semmel: 1 }, { liefertag: '2026-11-29' }), am(FREITAG_ABEND))).ok).toBe(true)
  })

  it('nicht für vergangene, zu ferne oder unmögliche Tage', async () => {
    for (const liefertag of ['2026-11-21', '2027-03-06', '2026-02-30', '28.11.2026', '']) {
      expect(await bestelle(db, eingabe({ semmel: 1 }, { liefertag }), am(FREITAG_VORMITTAG)), liefertag).toMatchObject({ ok: false })
    }
    expect((await db.collection('bestellungen').get()).empty).toBe(true)
  })

  it('nicht für Tage, an denen die Bäckerei geschlossen hat', async () => {
    await db.doc(`baeckereiSeiten/${baeckereiId}`).update({ einstellungen: { ...EINSTELLUNGEN, geschlossen: [{ von: '2026-11-28', bis: '2026-11-28' }] } })
    expect(await bestelle(db, eingabe({ semmel: 1 }), am(FREITAG_VORMITTAG))).toEqual({ ok: false, grund: 'tag-nicht-bestellbar' })
    expect((await bestelle(db, eingabe({ semmel: 1 }, { liefertag: '2026-11-29' }), am(FREITAG_VORMITTAG))).ok).toBe(true)
  })

  it('lehnt ab, was nicht auf dem Zettel steht', async () => {
    expect(await bestelle(db, eingabe({ torte: 1 }), am(FREITAG_VORMITTAG))).toEqual({ ok: false, grund: 'produkt-fehlt', produkte: ['torte'] })
    expect(await bestelle(db, eingabe({ semmel: 1 }, { daten: { ...daten(), zeit: '5:00' } }), am(FREITAG_VORMITTAG))).toEqual({ ok: false, grund: 'zeit-ungueltig' })
    expect(await bestelle(db, eingabe({ semmel: 1 }, { daten: { ...daten(), zahlung: 'karte' } }), am(FREITAG_VORMITTAG))).toEqual({ ok: false, grund: 'zahlung-ungueltig' })
    expect(await bestelle(db, eingabe({ semmel: 1 }, { slug: 'gibtsnicht' }), am(FREITAG_VORMITTAG))).toEqual({ ok: false, grund: 'baeckerei-fehlt' })
  })

  it('hält Kontingent und Kapazität ein', async () => {
    expect(await bestelle(db, eingabe({ semmel: 6 }), am(FREITAG_VORMITTAG))).toEqual({ ok: false, grund: 'zu-wenig', produkte: ['semmel'] })
    for (const email of ['a@x.at', 'b@x.at', 'c@x.at']) {
      expect((await bestelle(db, eingabe({ brot: 1 }, { daten: daten(email) }), am(FREITAG_VORMITTAG))).ok).toBe(true)
    }
    expect(await bestelle(db, eingabe({ brot: 1 }, { daten: daten('d@x.at') }), am(FREITAG_VORMITTAG))).toEqual({ ok: false, grund: 'voll' })
  })

  it('ohne Begrenzung (Kapazität 0) nimmt sie jede Bestellung an, bis das Gebäck ausgeht', async () => {
    await db.doc(`baeckereiSeiten/${baeckereiId}`).update({ 'einstellungen.kapazitaet': 0 })
    for (const email of ['a@x.at', 'b@x.at', 'c@x.at', 'd@x.at', 'e@x.at']) {
      expect((await bestelle(db, eingabe({ brot: 1 }, { daten: daten(email) }), am(FREITAG_VORMITTAG))).ok).toBe(true)
    }
    expect((await belegung())?.bestellungen).toBe(5)
  })

  it('verkauft das letzte Gebäck auch bei gleichzeitigen Bestellungen nur einmal', async () => {
    const ergebnisse = await Promise.all(['a@x.at', 'b@x.at', 'c@x.at'].map((email) =>
      bestelle(db, eingabe({ semmel: 2 }, { daten: daten(email) }), am(FREITAG_VORMITTAG))))
    expect(ergebnisse.filter((e) => e.ok)).toHaveLength(2)
    expect((await belegung())?.stueck.semmel).toBe(4)
  })

  it('höchstens drei offene Bestellungen pro E-Mail und Tag', async () => {
    await db.doc(`baeckereiSeiten/${baeckereiId}`).update({ 'einstellungen.kapazitaet': 10 })
    const ids: string[] = []
    for (let i = 0; i < 3; i++) {
      const e = await bestelle(db, eingabe({ brot: 1 }), am(FREITAG_VORMITTAG))
      if (e.ok) ids.push(e.id)
    }
    expect(await bestelle(db, eingabe({ brot: 1 }, { daten: daten('ANNA@beispiel.at') }), am(FREITAG_VORMITTAG))).toEqual({ ok: false, grund: 'zu-viele-bestellungen' })
    await storniere(db, ids[0], { uid: 'inhaber' }, FREITAG_VORMITTAG)
    expect((await bestelle(db, eingabe({ brot: 1 }), am(FREITAG_VORMITTAG))).ok).toBe(true)
  })
})

describe('sieheBestellung', () => {
  it('nur mit dem richtigen Schlüssel, ohne interne Felder', async () => {
    const e = await bestelle(db, eingabe({ semmel: 2 }), am(FREITAG_VORMITTAG))
    if (!e.ok) throw new Error(e.grund)
    const a = await sieheBestellung(db, e.id, e.token, FREITAG_VORMITTAG)
    expect(a).toMatchObject({ nummer: e.nummer, status: 'neu', stornierbar: true, gesamt: 3.2 })
    expect(a).not.toHaveProperty('zugangHash')
    expect(a).not.toHaveProperty('kunde')
    expect(await sieheBestellung(db, e.id, 'falsch', FREITAG_VORMITTAG)).toBeNull()
    expect(await sieheBestellung(db, 'gibtsnicht', e.token, FREITAG_VORMITTAG)).toBeNull()
    expect((await sieheBestellung(db, e.id, e.token, FREITAG_ABEND))?.stornierbar).toBe(false)
  })
})

describe('storniere', () => {
  it('Kundschaft bis zum Bestellschluss; gibt Plätze frei und schickt eine E-Mail', async () => {
    const e = await bestelle(db, eingabe({ semmel: 3 }), am(FREITAG_VORMITTAG))
    if (!e.ok) throw new Error(e.grund)
    expect(await storniere(db, e.id, { token: e.token }, FREITAG_VORMITTAG)).toEqual({ ok: true })
    expect((await db.doc(`bestellungen/${e.id}`).get()).data()).toMatchObject({ status: 'storniert', storniertVon: 'kunde' })
    expect(await belegung()).toMatchObject({ bestellungen: 0, stueck: { semmel: 0 } })
    const betreffe = (await db.collection('mail').get()).docs.map((d) => d.data().message.subject)
    expect(betreffe.some((b: string) => b.startsWith('Storniert'))).toBe(true)
    expect(await storniere(db, e.id, { token: e.token }, FREITAG_VORMITTAG)).toEqual({ ok: true })
    expect((await belegung())?.bestellungen).toBe(0)
  })

  it('nach dem Bestellschluss nur noch die Bäckerei', async () => {
    const e = await bestelle(db, eingabe({ semmel: 1 }), am(FREITAG_VORMITTAG))
    if (!e.ok) throw new Error(e.grund)
    expect(await storniere(db, e.id, { token: e.token }, FREITAG_ABEND)).toEqual({ ok: false, grund: 'zu-spaet' })
    expect(await storniere(db, e.id, { uid: 'fremd' }, FREITAG_ABEND)).toEqual({ ok: false, grund: 'nicht-gefunden' })
    expect(await storniere(db, e.id, { token: 'falsch' }, FREITAG_ABEND)).toEqual({ ok: false, grund: 'nicht-gefunden' })
    expect(await storniere(db, e.id, { uid: 'inhaber' }, FREITAG_ABEND)).toEqual({ ok: true })
  })

  it('Mitarbeit storniert nur mit dem Recht „bestellungen“', async () => {
    await db.doc(`baeckereien/${baeckereiId}`).update({ 'mitglieder.helfer': 'mitarbeit', 'mitglieder.leser': 'mitarbeit', rechte: { helfer: ['bestellungen'] } })
    const e = await bestelle(db, eingabe({ semmel: 1 }), am(FREITAG_VORMITTAG))
    if (!e.ok) throw new Error(e.grund)
    expect(await storniere(db, e.id, { uid: 'leser' }, FREITAG_ABEND)).toEqual({ ok: false, grund: 'nicht-gefunden' })
    expect(await storniere(db, e.id, { uid: 'helfer' }, FREITAG_ABEND)).toEqual({ ok: true })
  })

  it('Geliefertes bleibt geliefert', async () => {
    const e = await bestelle(db, eingabe({ semmel: 1 }), am(FREITAG_VORMITTAG))
    if (!e.ok) throw new Error(e.grund)
    await db.doc(`bestellungen/${e.id}`).update({ status: 'geliefert' })
    expect(await storniere(db, e.id, { uid: 'inhaber' }, FREITAG_ABEND)).toEqual({ ok: false, grund: 'schon-geliefert' })
  })
})

const mailsAn = async (to: string) => (await db.collection('mail').where('to', '==', to).get()).docs.map((d) => d.data().message.subject as string)

describe('Benachrichtigung der Bäckerei', () => {
  it('nur wenn eingeschaltet', async () => {
    await db.doc(`baeckereien/${baeckereiId}`).update({ benachrichtigung: { email: 'backstube@kornblume.test', bestellungen: false } })
    await bestelle(db, eingabe({ semmel: 1 }), am(FREITAG_VORMITTAG))
    expect(await mailsAn('backstube@kornblume.test')).toEqual([])
  })
  it('der Link in der E-Mail öffnet gleich den Liefertag der Bestellung', async () => {
    const e = await bestelle(db, eingabe({ semmel: 1 }), am(FREITAG_VORMITTAG))
    if (!e.ok) throw new Error(e.grund)
    const tag = (await db.doc(`bestellungen/${e.id}`).get()).data()!.liefertag as string
    const mails = (await db.collection('mail').where('to', '==', 'backstube@kornblume.test').get()).docs.map((d) => d.data())
    const neu = mails.find((m) => m.message.subject.startsWith('Neue Bestellung'))
    expect(neu?.message.text).toContain(`/verwaltung/bestellungen?tag=${tag}`)
    expect(tag).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
  it('bei Storno durch die Kundschaft, nicht bei eigenem', async () => {
    const e = await bestelle(db, eingabe({ semmel: 1 }), am(FREITAG_VORMITTAG))
    if (!e.ok) throw new Error(e.grund)
    await storniere(db, e.id, { token: e.token }, FREITAG_VORMITTAG, { url: URL })
    const f = await bestelle(db, eingabe({ semmel: 1 }, { daten: daten('b@x.at') }), am(FREITAG_VORMITTAG))
    if (!f.ok) throw new Error(f.grund)
    await storniere(db, f.id, { uid: 'inhaber' }, FREITAG_VORMITTAG, { url: URL })
    const betreffe = await mailsAn('backstube@kornblume.test')
    expect(betreffe.filter((b) => b.startsWith('Neue Bestellung'))).toHaveLength(2)
    expect(betreffe.filter((b) => b.startsWith('Storniert'))).toHaveLength(1)
  })
})

describe('Kontakt der Bäckerei in E-Mails', () => {
  it('Antworten gehen an die Bäckerei, und die E-Mail nennt Telefon und Adresse', async () => {
    await db.doc(`baeckereiSeiten/${baeckereiId}`).update({ kontakt: { ...IMPRESSUM, telefon: '+43 732 000' } })
    const e = await bestelle(db, eingabe({ semmel: 1 }), am(FREITAG_VORMITTAG))
    if (!e.ok) throw new Error(e.grund)
    const mail = (await db.collection('mail').where('to', '==', 'anna@beispiel.at').get()).docs[0].data()
    expect(mail.replyTo).toBe('hallo@kornblume.test')
    expect(mail.message.text).toContain('Fragen? +43 732 000 · hallo@kornblume.test')
    await storniere(db, e.id, { token: e.token }, FREITAG_VORMITTAG)
    const storno = (await db.collection('mail').where('to', '==', 'anna@beispiel.at').get()).docs.map((d) => d.data()).find((m) => m.message.subject.startsWith('Storniert'))
    expect(storno?.replyTo).toBe('hallo@kornblume.test')
  })
  it('ohne vollständiges Impressum nimmt die Bäckerei keine Bestellungen an', async () => {
    await db.doc(`baeckereiSeiten/${baeckereiId}`).update({ kontakt: { ...IMPRESSUM, strasse: '' } })
    expect(await bestelle(db, eingabe({ semmel: 1 }), am(FREITAG_VORMITTAG))).toEqual({ ok: false, grund: 'nicht-bereit' })
    await db.doc(`baeckereiSeiten/${baeckereiId}`).update({ kontakt: null })
    expect(await bestelle(db, eingabe({ semmel: 1 }), am(FREITAG_VORMITTAG))).toEqual({ ok: false, grund: 'nicht-bereit' })
    expect((await db.collection('mail').get()).size).toBe(0)
  })
})

describe('Wiederholen und Unsinn', () => {
  it('dieselbe Anfrage zweimal ergibt eine Bestellung', async () => {
    const anfrage = 'a'.repeat(32)
    const a = await bestelle(db, eingabe({ semmel: 2 }, { anfrage }), am(FREITAG_VORMITTAG))
    const b = await bestelle(db, eingabe({ semmel: 2 }, { anfrage }), am(FREITAG_VORMITTAG))
    expect(a).toMatchObject({ ok: true, token: anfrage })
    expect(b).toEqual(a.ok ? { ok: true, id: a.id, nummer: a.nummer, token: anfrage } : null)
    expect((await db.collection('bestellungen').get()).size).toBe(1)
    expect(await belegung()).toMatchObject({ bestellungen: 1, stueck: { semmel: 2 } })
    expect(await mailsAn('anna@beispiel.at')).toHaveLength(1)
    // Der Schlüssel der Anfrage öffnet die Bestellung wie sonst der vom Server.
    expect(await sieheBestellung(db, a.ok ? a.id : '', anfrage, FREITAG_VORMITTAG)).not.toBeNull()
  })

  it('kaputte Anfrage-Schlüssel, Slugs und IDs ergeben saubere Gründe statt „internal“', async () => {
    expect(await bestelle(db, eingabe({ semmel: 1 }, { anfrage: 'kurz' }), am(FREITAG_VORMITTAG))).toEqual({ ok: false, grund: 'eingabe-ungueltig' })
    expect(await bestelle(db, eingabe({ semmel: 1 }, { slug: 'a/b' }), am(FREITAG_VORMITTAG))).toEqual({ ok: false, grund: 'baeckerei-fehlt' })
    expect(await bestelle(db, eingabe({ semmel: 1 }, { slug: '' }), am(FREITAG_VORMITTAG))).toEqual({ ok: false, grund: 'baeckerei-fehlt' })
    expect(await sieheBestellung(db, 'x/y', 'egal', FREITAG_VORMITTAG)).toBeNull()
    expect(await storniere(db, 'x/y', { token: 'egal' }, FREITAG_VORMITTAG)).toEqual({ ok: false, grund: 'nicht-gefunden' })
  })
})

describe('aendere', () => {
  it('tauscht Mengen, Fenster und Notiz und rechnet die Belegung um', async () => {
    const e = await bestelle(db, eingabe({ semmel: 4 }), am(FREITAG_VORMITTAG))
    if (!e.ok) throw new Error(e.grund)
    expect(await aendere(db, e.id, e.token, { korb: { semmel: 1, brot: 2 }, zeit: '6:30', hinweis: 'Bitte läuten', erinnern: false }, am(FREITAG_VORMITTAG))).toEqual({ ok: true })
    const b = (await db.doc(`bestellungen/${e.id}`).get()).data()!
    expect(b).toMatchObject({ zeit: '6:30', hinweis: 'Bitte läuten', zwischensumme: 10.4, lieferung: 2, erinnern: false, erinnert: true })
    expect(await belegung()).toMatchObject({ bestellungen: 1, stueck: { semmel: 1, brot: 2 } })
    expect((await mailsAn('anna@beispiel.at')).some((x) => x.startsWith('Geändert'))).toBe(true)
    expect((await mailsAn('backstube@kornblume.test')).some((x) => x.startsWith('Geändert'))).toBe(true)
  })
  it('behält Preis und pausierte Produkte, wenn nur das Fenster geändert wird', async () => {
    const e = await bestelle(db, eingabe({ semmel: 4, brot: 1 }), am(FREITAG_VORMITTAG))
    if (!e.ok) throw new Error(e.grund)
    // Die Bäckerei pausiert das Brot, erhöht den Semmelpreis und senkt das Kontingent unter die vergebene Menge.
    await db.doc(`baeckereiSeiten/${baeckereiId}`).update({
      produkte: [{ id: 'semmel', name: 'Kaisersemmel', notiz: '', preis: 0.7, form: 'semmel', kontingent: 2, allergene: ['A'] }],
    })
    expect(await aendere(db, e.id, e.token, { korb: { semmel: 4, brot: 1 }, zeit: '6:30', hinweis: '' }, am(FREITAG_VORMITTAG))).toEqual({ ok: true })
    const b = (await db.doc(`bestellungen/${e.id}`).get()).data()!
    expect(b.positionen).toEqual([
      { id: 'semmel', name: 'Kaisersemmel', preis: 0.6, menge: 4 },
      { id: 'brot', name: 'Bauernbrot', preis: 4.9, menge: 1 },
    ])
    expect(b.zwischensumme).toBe(7.3)
    // Mehr vom pausierten Brot oder mehr Semmeln als das Kontingent geht nicht.
    expect(await aendere(db, e.id, e.token, { korb: { semmel: 4, brot: 2 }, zeit: '6:30', hinweis: '' }, am(FREITAG_VORMITTAG))).toMatchObject({ ok: false, grund: 'produkt-fehlt' })
    expect(await aendere(db, e.id, e.token, { korb: { semmel: 5 }, zeit: '6:30', hinweis: '' }, am(FREITAG_VORMITTAG))).toMatchObject({ ok: false, grund: 'zu-wenig' })
  })
  it('die eigenen Mengen zählen beim Prüfen nicht doppelt', async () => {
    const e = await bestelle(db, eingabe({ semmel: 5 }), am(FREITAG_VORMITTAG))
    if (!e.ok) throw new Error(e.grund)
    expect((await aendere(db, e.id, e.token, { korb: { semmel: 5 }, zeit: '7:00', hinweis: '' }, am(FREITAG_VORMITTAG))).ok).toBe(true)
    expect(await aendere(db, e.id, e.token, { korb: { semmel: 6 }, zeit: '7:00', hinweis: '' }, am(FREITAG_VORMITTAG))).toEqual({ ok: false, grund: 'zu-wenig', produkte: ['semmel'] })
  })
  it('nur mit Schlüssel, nur bis zum Bestellschluss, nur gültige Fenster', async () => {
    const e = await bestelle(db, eingabe({ semmel: 1 }), am(FREITAG_VORMITTAG))
    if (!e.ok) throw new Error(e.grund)
    const aenderung = { korb: { semmel: 2 }, zeit: '7:00', hinweis: '' }
    expect(await aendere(db, e.id, 'falsch', aenderung, am(FREITAG_VORMITTAG))).toEqual({ ok: false, grund: 'nicht-gefunden' })
    expect(await aendere(db, e.id, e.token, aenderung, am(FREITAG_ABEND))).toEqual({ ok: false, grund: 'zu-spaet' })
    expect(await aendere(db, e.id, e.token, { ...aenderung, zeit: '5:00' }, am(FREITAG_VORMITTAG))).toEqual({ ok: false, grund: 'zeit-ungueltig' })
    expect(await aendere(db, e.id, e.token, { ...aenderung, korb: {} }, am(FREITAG_VORMITTAG))).toEqual({ ok: false, grund: 'korb-leer' })
  })
})

describe('erinnere', () => {
  const FREITAG_16 = new Date(Date.UTC(2026, 10, 27, 15, 0)) // 16:00 Wien
  const FREITAG_1830 = FREITAG_ABEND

  it('am Vorabend nach dem Bestellschluss, einmal, nur wer es will', async () => {
    const a = await bestelle(db, eingabe({ semmel: 1 }), am(FREITAG_VORMITTAG))
    const b = await bestelle(db, eingabe({ semmel: 1 }, { daten: { ...daten('b@x.at'), erinnern: false } }), am(FREITAG_VORMITTAG))
    const c = await bestelle(db, eingabe({ semmel: 1 }, { daten: daten('c@x.at') }), am(FREITAG_VORMITTAG))
    if (!a.ok || !b.ok || !c.ok) throw new Error('Bestellung fehlgeschlagen')
    await storniere(db, c.id, { token: c.token }, FREITAG_VORMITTAG)

    expect(await erinnere(db, FREITAG_16)).toBe(0)
    expect(await erinnere(db, FREITAG_1830)).toBe(1)
    expect(await erinnere(db, FREITAG_1830)).toBe(0)
    const betreffe = await mailsAn('anna@beispiel.at')
    expect(betreffe.filter((x) => x.startsWith('Morgen früh'))).toHaveLength(1)
    expect(await mailsAn('b@x.at')).toEqual(expect.not.arrayContaining([expect.stringMatching(/^Morgen/)]))
  })

  it('auch wenn der Bestellschluss erst am Liefertag liegt (tageVorher: 0)', async () => {
    await db.doc(`baeckereiSeiten/${baeckereiId}`).update({ 'einstellungen.bestellschluss': { tageVorher: 0, uhrzeit: '0:30' } })
    const a = await bestelle(db, eingabe({ semmel: 1 }), am(FREITAG_VORMITTAG))
    if (!a.ok) throw new Error('Bestellung fehlgeschlagen')
    expect((await db.doc(`bestellungen/${a.id}`).get()).data()!.bestellschluss).toBe('2026-11-28T00:30')
    expect(await erinnere(db, FREITAG_16)).toBe(0)
    expect(await erinnere(db, FREITAG_1830)).toBe(1)
  })
})
