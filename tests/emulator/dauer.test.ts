import { deleteApp, initializeApp, type App } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { legeBaeckereiAn } from '../../functions/src/anlegen'
import { storniere } from '../../functions/src/bestellung'
import { fuehreDauerAus, gleicheDauerAb, speichereDauer } from '../../functions/src/dauer'
import { bestelleAlsFirma, loescheFirma, sieheFirma, speichereFirma } from '../../functions/src/firmen'
import { IMPRESSUM } from './impressum'

// Dauerbestellungen der Firmen (functions/src/dauer.ts) gegen den Firestore-Emulator.
const PROJEKT = 'demo-semmelpost'
const FR_27 = new Date(Date.UTC(2026, 10, 27, 9, 0)) // Freitag, 10 Uhr in Wien; Bestellschluss für Samstag ist um 12
const url = (slug: string) => `https://${slug}.semmelpost.test`
const am = { url, jetzt: FR_27 }
const um = (tag: number, stundeUtc: number) => ({ url, jetzt: new Date(Date.UTC(2026, 10, tag, stundeUtc, 1)) })

let app: App
let db: Firestore
let id: string
let firmaId: string
let schluessel: string

const EINSTELLUNGEN = {
  liefertage: [6, 0], bestellschluss: { tageVorher: 1, uhrzeit: '18:00' }, backbeginn: '3:00', zeitfenster: ['6:30'], fensterMinuten: 30,
  liefergebuehr: 2, gratisAb: 20, kapazitaet: 5, kartenzahlung: false, liefergebiet: { plz: ['4020'], strassen: [] }, vorausTage: 4, geschlossen: [] as { von: string; bis: string }[],
}
const produkt = (pid: string, name: string) => ({ id: pid, name, notiz: '', preis: 1, form: 'semmel', kontingent: 50, allergene: ['A'] })
const SEMMEL = produkt('semmel', 'Kaisersemmel')
const KIPFERL = produkt('kipferl', 'Kipferl')
const SEITE = { name: 'Backstube Kornblume', slug: 'kornblume', einstellungen: EINSTELLUNGEN, kontakt: IMPRESSUM, produkte: [SEMMEL, KIPFERL] }
const ort = (oid: string, name: string) => ({ id: oid, name, strasse: 'Hauptplatz', hausnummer: '5', stock: '', plz: '4020', zeit: '5:30', hinweis: '' })
const FIRMA = {
  name: 'Hotel Probe', uid: '', ansprechperson: 'Kim Probe', email: 'kueche@hotel.test', telefon: '', rechnungsadresse: '',
  orte: [ort('kueche', 'Küche'), ort('filiale', 'Filiale')],
  preise: [{ produktId: 'semmel', preis: 0.5, hoechstens: 200 }, { produktId: 'kipferl', preis: 1.2, hoechstens: null }],
  liefertage: [1, 3, 6], bestellschluss: { tageVorher: 1, uhrzeit: '12:00' }, sprache: 'de', aktiv: true,
}
/** Küche: Mo 100 Semmeln, Sa 50 und 10 Kipferl; Filiale: Mo 40 Semmeln. */
const PLAN = { kueche: { 1: { semmel: 100 }, 6: { kipferl: 10, semmel: 50 } }, filiale: { 1: { semmel: 40 } } }

const mails = async (an: string) => (await db.collection('mail').where('to', '==', an).get()).docs.map((d) => d.data().message as { subject: string; text: string })
const bestellungen = async () => (await db.collection('bestellungen').orderBy('liefertag').get()).docs.map((d) => ({ id: d.id, ...d.data() }) as Record<string, any>)
const am2 = async (tag: string, o = 'kueche') => (await bestellungen()).find((b) => b.liefertag === tag && b.firmaOrt === o)
const mengen = (b: Record<string, any> | undefined) => b && Object.fromEntries(b.positionen.map((p: { id: string; menge: number }) => [p.id, p.menge]))
const plane = (plan: unknown, pause: unknown = null, u = am) => speichereDauer(db, { schluessel }, { id: firmaId, dauer: { plan, pause } }, u)
const speichere = (mehr: Record<string, unknown>, u = am) => speichereFirma(db, 'inhaber', { baeckereiId: id, id: firmaId, firma: { ...FIRMA, ...mehr } }, u)
const will = (tag: string, korb: Record<string, number>, o = 'kueche') => bestelleAlsFirma(db, firmaId, schluessel, { ort: o, liefertag: tag, korb, hinweis: '' }, am)
const seite = (mehr: Record<string, unknown>) => db.doc(`baeckereiSeiten/${id}`).update(mehr)

beforeAll(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Nur gegen den Emulator: npm run test:emulator')
  app = initializeApp({ projectId: PROJEKT }, 'dauer-test')
  db = getFirestore(app)
})
afterAll(async () => { await deleteApp(app) })
beforeEach(async () => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJEKT}/databases/(default)/documents`, { method: 'DELETE' })
  const e = await legeBaeckereiAn(db, 'inhaber', { name: 'Backstube Kornblume', ort: 'Linz', slug: 'kornblume', sprache: 'de' }, FR_27)
  if (!e.ok) throw new Error(e.grund)
  id = e.baeckereiId
  await db.doc(`baeckereien/${id}`).update({
    'mitglieder.helfer': 'mitarbeit', 'rechte.helfer': ['bestellungen'], 'mitglieder.buero': 'mitarbeit', 'rechte.buero': ['firmen'],
    benachrichtigung: { bestellungen: true, email: 'backstube@kornblume.test' },
  })
  await db.doc(`baeckereiSeiten/${id}`).set(SEITE)
  const f = await speichereFirma(db, 'inhaber', { baeckereiId: id, firma: FIRMA }, am)
  if (!f.ok || !f.link) throw new Error('firma')
  firmaId = f.id
  schluessel = f.link.split('?k=')[1]
})

describe('Dauerbestellung speichern', () => {
  it('legt für alle bestellbaren Tage echte Bestellungen an und schickt genau eine E-Mail an jede Seite', async () => {
    expect(await plane(PLAN)).toEqual({ ok: true, art: 'neu' })
    const alle = await bestellungen()
    // Zehn Liefertage im Voraus: Sa, Mo, Mi … – mittwochs steht nichts im Plan.
    expect([...new Set(alle.map((b) => b.liefertag))]).toEqual(['2026-11-28', '2026-11-30', '2026-12-05', '2026-12-07', '2026-12-12', '2026-12-14', '2026-12-19'])
    expect(alle.filter((b) => b.liefertag === '2026-11-30')).toHaveLength(2)
    expect(await am2('2026-11-28')).toMatchObject({
      firmaId, baeckereiId: id, status: 'neu', ausDauer: true, zahlung: 'rechnung', gesamt: 37, lieferung: 0, bestellschluss: '2026-11-27T12:00', zeit: '5:30',
      kunde: { name: 'Hotel Probe – Küche' }, zugangHash: null,
      positionen: [{ id: 'semmel', name: 'Kaisersemmel', preis: 0.5, menge: 50 }, { id: 'kipferl', name: 'Kipferl', preis: 1.2, menge: 10 }],
    })
    expect((await db.collection('belegung').get()).size).toBe(0)
    const [anFirma, ...mehr] = await mails('kueche@hotel.test')
    expect(mehr).toEqual([])
    expect(anFirma.subject).toBe('Eure Dauerbestellung bei Backstube Kornblume')
    expect(anFirma.text).toContain('Küche, Hauptplatz 5, 4020:\nMo: 100× Kaisersemmel\nSa: ')
    expect(anFirma.text).toContain(`/b2b/${firmaId}?k=${schluessel}`)
    const anBaeckerei = await mails('backstube@kornblume.test')
    expect(anBaeckerei.map((m) => m.subject)).toEqual(['Neue Dauerbestellung: Hotel Probe'])
    expect(anBaeckerei[0].text).not.toContain(schluessel)
    expect(await sieheFirma(db, firmaId, schluessel, FR_27)).toMatchObject({ liefertage: [1, 3, 6], dauer: { plan: PLAN, pause: null }, fehlend: [] })
  })
  it('noch einmal dasselbe tut nichts', async () => {
    await plane(PLAN)
    const vorher = await bestellungen()
    expect(await plane(PLAN)).toEqual({ ok: true, art: 'gleich' })
    expect(await gleicheDauerAb(db, firmaId, am)).toEqual({ angelegt: 0, geaendert: 0, entfernt: 0 })
    expect(await bestellungen()).toEqual(vorher)
    expect(await mails('kueche@hotel.test')).toHaveLength(1)
  })
  it('weist ab, was nicht passt', async () => {
    expect(await speichereDauer(db, { schluessel: 'falsch' }, { id: firmaId, dauer: { plan: PLAN } }, am)).toEqual({ ok: false, grund: 'nicht-gefunden' })
    expect(await plane({ woanders: { 1: { semmel: 1 } } })).toEqual({ ok: false, grund: 'eingabe-ungueltig' })
    expect(await plane({ kueche: { 1: { semmel: 1.5 } } })).toEqual({ ok: false, grund: 'eingabe-ungueltig' })
    expect(await plane({ kueche: { 1: { brot: 1 } } })).toEqual({ ok: false, grund: 'produkt-fehlt', produkte: ['brot'] })
    expect(await plane({ kueche: { 1: { semmel: 150 } }, filiale: { 1: { semmel: 51 } } })).toEqual({ ok: false, grund: 'zu-wenig', produkte: ['semmel'] })
    expect(await plane(PLAN, { von: '2026-12-10', bis: '2026-12-01' })).toEqual({ ok: false, grund: 'pause-ungueltig' })
    expect(await bestellungen()).toEqual([])
  })
  it('die Bäckerei darf es mit dem Recht „firmen“ auch, die Firma bekommt den Plan ohne Link', async () => {
    const als = (uid: string) => speichereDauer(db, { uid }, { baeckereiId: id, id: firmaId, dauer: { plan: PLAN, pause: null } }, am)
    expect(await als('helfer')).toEqual({ ok: false, grund: 'nicht-erlaubt' })
    expect(await als('fremd')).toEqual({ ok: false, grund: 'nicht-erlaubt' })
    expect(await als('buero')).toEqual({ ok: true, art: 'neu' })
    expect((await mails('kueche@hotel.test'))[0].text).not.toContain('?k=')
    expect(await mails('backstube@kornblume.test')).toEqual([])
  })
})

describe('Abgleich', () => {
  it('ein neuer Plan ändert, ergänzt und entfernt, was noch ihm gehört', async () => {
    await plane(PLAN)
    const nummer = (await am2('2026-11-30'))!.nummer
    expect(await plane({ kueche: { 1: { semmel: 120 }, 3: { kipferl: 5 } } })).toEqual({ ok: true, art: 'geaendert' })
    expect(await am2('2026-11-30')).toMatchObject({ nummer, gesamt: 60 })
    expect(mengen(await am2('2026-12-02'))).toEqual({ kipferl: 5 })
    expect(await am2('2026-11-28')).toBeUndefined()
    expect(await am2('2026-11-30', 'filiale')).toBeUndefined()
    expect(await plane({})).toEqual({ ok: true, art: 'beendet' })
    expect(await bestellungen()).toEqual([])
    expect((await db.doc(`firmen/${firmaId}`).get()).data()?.dauerAb).toBeNull()
  })
  it('lässt Tage in Ruhe, die jemand selbst bestellt, geändert oder storniert hat', async () => {
    await will('2026-12-05', { semmel: 7 })
    await plane(PLAN)
    expect(mengen(await am2('2026-12-05'))).toEqual({ semmel: 7 })
    expect(await will('2026-11-30', { semmel: 80 })).toMatchObject({ ok: true, art: 'geaendert' })
    expect(await will('2026-12-07', {})).toMatchObject({ ok: true, art: 'storniert' })
    expect(await storniere(db, (await am2('2026-12-12'))!.id, { uid: 'helfer' }, FR_27)).toEqual({ ok: true })
    await plane({ kueche: { 1: { semmel: 10 }, 6: { semmel: 10 } } })
    expect(mengen(await am2('2026-11-30'))).toEqual({ semmel: 80 })
    expect(await am2('2026-12-07')).toMatchObject({ status: 'storniert', storniertVon: 'kunde' })
    expect(await am2('2026-12-12')).toMatchObject({ status: 'storniert', storniertVon: 'baeckerei' })
    expect(mengen(await am2('2026-12-14'))).toEqual({ semmel: 10 })
  })
  it('nach dem Bestellschluss und nach dem Packen bleibt alles, wie es ist', async () => {
    await plane(PLAN)
    await db.doc(`bestellungen/${(await am2('2026-11-30'))!.id}`).update({ status: 'gepackt' })
    await plane({}, null, um(27, 12)) // 13 Uhr, der Samstag ist zu
    expect((await bestellungen()).map((b) => [b.liefertag, b.firmaOrt])).toEqual([['2026-11-28', 'kueche'], ['2026-11-30', 'kueche']])
  })
  it('Pause: in der Zeit kommt nichts, danach geht es weiter', async () => {
    await plane(PLAN, { von: '2026-11-30', bis: '2026-12-07' })
    expect([...new Set((await bestellungen()).map((b) => b.liefertag))]).toEqual(['2026-11-28', '2026-12-12', '2026-12-14', '2026-12-19'])
    expect(await plane(PLAN)).toEqual({ ok: true, art: 'geaendert' })
    expect(await am2('2026-12-05')).toBeDefined()
  })
  it('die Höchstmenge gilt über alle Orte: Was einzeln bestellt ist, geht vor', async () => {
    await will('2026-11-30', { semmel: 170 }, 'filiale')
    await plane(PLAN)
    expect(mengen(await am2('2026-11-30'))).toEqual({ semmel: 30 })
    expect(mengen(await am2('2026-12-07'))).toEqual({ semmel: 100 })
    // Gesagt wird es, wenn der Montag als Nächster dran ist – und nur einmal.
    await fuehreDauerAus(db, um(27, 12))
    await fuehreDauerAus(db, um(27, 12), true)
    const kuerzung = (await mails('kueche@hotel.test')).filter((m) => m.subject.includes('kommt anders'))
    expect(kuerzung).toHaveLength(1)
    expect(kuerzung[0].text).toContain('Montag, 30. November: 30 statt 100 Stück Kaisersemmel')
  })
})

describe('Änderungen der Bäckerei', () => {
  it('neue Preise, Zeiten und Orte gelten auch für die Dauerbestellung', async () => {
    await plane(PLAN)
    await speichere({ orte: [{ ...ort('kueche', 'Küche'), zeit: '4:45' }], preise: [{ produktId: 'semmel', preis: 0.6, hoechstens: null }], liefertage: [1, 3] })
    expect(await am2('2026-11-30')).toMatchObject({ gesamt: 60, zeit: '4:45' })
    expect((await bestellungen()).every((b) => b.firmaOrt === 'kueche' && new Date(b.liefertag).getDay() === 1)).toBe(true)
  })
  it('anhalten nimmt die Tage weg und sagt es der Firma, weiterlaufen bringt sie zurück', async () => {
    await plane(PLAN)
    await will('2026-12-05', { semmel: 7 })
    const vorher = (await bestellungen()).length
    await speichere({ aktiv: false })
    expect((await bestellungen()).map((b) => b.liefertag)).toEqual(['2026-12-05'])
    await speichere({ aktiv: true })
    expect(await bestellungen()).toHaveLength(vorher)
    expect((await mails('kueche@hotel.test')).map((m) => m.subject)).toEqual(expect.arrayContaining(['Angehalten: eure Dauerbestellung bei Backstube Kornblume', 'Läuft wieder: eure Dauerbestellung bei Backstube Kornblume']))
  })
  it('Löschen nimmt mit, was nur der Plan angelegt hat', async () => {
    await plane(PLAN)
    await will('2026-12-05', { semmel: 7 })
    expect(await loescheFirma(db, 'inhaber', { baeckereiId: id, id: firmaId }, FR_27)).toMatchObject({ ok: true })
    expect((await bestellungen()).map((b) => b.liefertag)).toEqual(['2026-12-05'])
    expect((await mails('kueche@hotel.test')).some((m) => m.subject.startsWith('Angehalten'))).toBe(true)
  })
  it('eine Schließzeit räumt die Tage und wird einmal gemeldet', async () => {
    await plane(PLAN)
    await seite({ einstellungen: { ...EINSTELLUNGEN, geschlossen: [{ von: '2026-12-05', bis: '2026-12-08' }] } })
    await fuehreDauerAus(db, am, true)
    await fuehreDauerAus(db, am, true)
    expect(await am2('2026-12-05')).toBeUndefined()
    expect(await am2('2026-12-07')).toBeUndefined()
    const zu = (await mails('kueche@hotel.test')).filter((m) => m.subject.includes('kommt anders'))
    expect(zu).toHaveLength(1)
    expect(zu[0].text).toContain('von Samstag, 5. Dezember bis Dienstag, 8. Dezember geschlossen')
  })
  it('vom Zettel genommen: angelegte Tage behalten es, neue bekommen es erst wieder, wenn es zurück ist', async () => {
    await plane(PLAN)
    await seite({ produkte: [SEMMEL] })
    await fuehreDauerAus(db, um(27, 12)) // der Samstag ist zu, ein weiterer Tag rückt nach
    expect(mengen(await am2('2026-12-05'))).toEqual({ semmel: 50, kipferl: 10 })
    expect(mengen(await am2('2026-12-19'))).toEqual({ semmel: 50, kipferl: 10 })
    expect(await sieheFirma(db, firmaId, schluessel, FR_27)).toMatchObject({ fehlend: [{ id: 'kipferl', name: 'Kipferl' }] })
    // Ein neuer Plan darf es behalten, obwohl es gerade nicht zu haben ist.
    expect(await plane({ kueche: { 1: { kipferl: 3, semmel: 100 }, 6: { kipferl: 10 } } })).toMatchObject({ ok: true })
    expect(mengen(await am2('2026-11-30'))).toEqual({ semmel: 100 })
    await fuehreDauerAus(db, um(27, 12), true)
    await fuehreDauerAus(db, um(29, 12), true)
    const fehlt = (await mails('kueche@hotel.test')).filter((m) => m.subject.includes('kommt anders'))
    expect(fehlt).toHaveLength(1)
    expect(fehlt[0].text).toContain('Kipferl gibt es gerade nicht. Es fehlt ab Montag, 30. November')
    await seite({ produkte: [SEMMEL, KIPFERL] })
    await fuehreDauerAus(db, um(29, 12), true)
    expect(mengen(await am2('2026-12-07'))).toEqual({ semmel: 100, kipferl: 3 })
  })
})

describe('Gebäck nur für Firmen', () => {
  it('geht in den Wochenplan und bleibt beim nächsten Abgleich stehen', async () => {
    const blech = db.doc(`baeckereien/${id}/produkte/blech`)
    await blech.set({ name: 'Semmelblech', notiz: '', preis: 24, form: 'semmel', kontingent: 0, allergene: ['A'], reihenfolge: 9, aktiv: true, nurFirmen: true })
    await speichere({ preise: [...FIRMA.preise, { produktId: 'blech', preis: 21.5, hoechstens: null }] })
    expect(await plane({ kueche: { 6: { blech: 2, semmel: 10 } } })).toMatchObject({ ok: true, art: 'neu' })
    expect((await am2('2026-11-28'))!.positionen).toEqual([
      { id: 'semmel', name: 'Kaisersemmel', preis: 0.5, menge: 10 }, { id: 'blech', name: 'Semmelblech', preis: 21.5, menge: 2 },
    ])
    expect((await sieheFirma(db, firmaId, schluessel, FR_27))!.fehlend).toEqual([])
    expect(await gleicheDauerAb(db, firmaId, am)).toEqual({ angelegt: 0, geaendert: 0, entfernt: 0 })
  })
})

describe('Regelmäßiger Lauf', () => {
  it('liest nur fällige Firmen und rückt den nächsten Tag nach', async () => {
    await plane(PLAN)
    expect((await db.doc(`firmen/${firmaId}`).get()).data()?.dauerAb).toBe('2026-11-27T12:00')
    expect(await fuehreDauerAus(db, am, false)).toEqual({ angelegt: 0, geaendert: 0, entfernt: 0 })
    expect(await am2('2026-12-21')).toBeUndefined()
    await fuehreDauerAus(db, um(27, 12), false) // Mi 30.11.… rückt nach: der 21.12. ist der zehnte Tag
    expect(await am2('2026-12-21')).toBeDefined()
    expect((await db.doc(`firmen/${firmaId}`).get()).data()?.dauerAb).toBe('2026-11-29T12:00')
  })
  it('Firmen ohne Plan kommen nicht vor', async () => {
    await will('2026-11-28', { semmel: 5 })
    expect(await fuehreDauerAus(db, am, true)).toEqual({ angelegt: 0, geaendert: 0, entfernt: 0 })
    expect(await bestellungen()).toHaveLength(1)
  })
})
