import { deleteApp, initializeApp, type App } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { legeBaeckereiAn } from '../../functions/src/anlegen'
import { bestelle, storniere } from '../../functions/src/bestellung'
import { bestelleAlsFirma, erneuereFirmenLink, loescheFirma, sieheFirma, speichereFirma } from '../../functions/src/firmen'
import { IMPRESSUM } from './impressum'

// Geschäftskund:innen (functions/src/firmen.ts) gegen den Firestore-Emulator: Link, Preisliste, Orte, Höchstmengen.
const PROJEKT = 'demo-semmelpost'
const FR_27 = new Date(Date.UTC(2026, 10, 27, 9, 0)) // 10 Uhr in Wien
const URL = (slug: string) => `https://${slug}.semmelpost.test`
const am = { url: URL, jetzt: FR_27 }

let app: App
let db: Firestore
let id: string
let firmaId: string
let schluessel: string

const EINSTELLUNGEN = {
  liefertage: [6, 0], bestellschluss: { tageVorher: 1, uhrzeit: '18:00' }, backbeginn: '3:00', zeitfenster: ['6:30', '7:00'], fensterMinuten: 30,
  liefergebuehr: 2, gratisAb: 20, kapazitaet: 5, kartenzahlung: false, liefergebiet: { plz: ['4020'], strassen: [] }, vorausTage: 4, geschlossen: [],
}
const produkt = (pid: string, name: string, preis: number) => ({ id: pid, name, notiz: '', preis, form: 'semmel', kontingent: 50, allergene: ['A'] })
const SEITE = {
  name: 'Backstube Kornblume', slug: 'kornblume', einstellungen: EINSTELLUNGEN, kontakt: IMPRESSUM,
  produkte: [produkt('semmel', 'Kaisersemmel', 0.6), produkt('kipferl', 'Kipferl', 1.5), produkt('brot', 'Hausbrot', 4)],
}
const ort = (oid: string, name: string) => ({ id: oid, name, strasse: 'Hauptplatz', hausnummer: '5', stock: '', plz: '4020', zeit: '5:30', hinweis: 'Hintereingang' })
const FIRMA = {
  name: 'Hotel Probe', uid: 'ATU00000000', ansprechperson: 'Kim Probe', email: 'kueche@hotel.test', telefon: '0732 1', rechnungsadresse: 'Hotel Probe GmbH',
  orte: [ort('kueche', 'Küche'), ort('filiale', 'Filiale')],
  preise: [{ produktId: 'semmel', preis: 0.45, hoechstens: 200 }, { produktId: 'kipferl', preis: 1.2, hoechstens: null }],
  liefertage: [1, 2, 3, 4, 5, 6, 0], bestellschluss: { tageVorher: 1, uhrzeit: '12:00' }, sprache: 'de', aktiv: true,
}
const mails = async () => (await db.collection('mail').get()).docs.map((d) => d.data())
const bestellungen = async () => (await db.collection('bestellungen').get()).docs.map((d) => d.data())
const will = (korb: Record<string, number>, mehr: Record<string, unknown> = {}, u = am) =>
  bestelleAlsFirma(db, firmaId, schluessel, { ort: 'kueche', liefertag: '2026-11-28', korb, hinweis: '', ...mehr }, u)
const speichere = (mehr: Record<string, unknown>) => speichereFirma(db, 'inhaber', { baeckereiId: id, id: firmaId, firma: { ...FIRMA, ...mehr } }, am)

beforeAll(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Nur gegen den Emulator: npm run test:emulator')
  app = initializeApp({ projectId: PROJEKT }, 'firmen-test')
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
  })
  await db.doc(`baeckereiSeiten/${id}`).set(SEITE)
  const f = await speichereFirma(db, 'inhaber', { baeckereiId: id, firma: FIRMA }, am)
  if (!f.ok || !f.link) throw new Error('firma')
  firmaId = f.id
  schluessel = f.link.split('?k=')[1]
})

describe('Firmen verwalten', () => {
  it('legt an, zeigt den Link einmal und speichert nur seinen Hash', async () => {
    const d = (await db.doc(`firmen/${firmaId}`).get()).data()!
    expect(d).toMatchObject({ baeckereiId: id, name: 'Hotel Probe', erstelltVon: 'inhaber' })
    expect(JSON.stringify(d)).not.toContain(schluessel)
    expect(await mails()).toEqual([])
    // `id: null` kommt so aus dem Browser, wenn es noch keine gibt.
    const mit = await speichereFirma(db, 'buero', { baeckereiId: id, id: null, firma: { ...FIRMA, sprache: 'en' }, senden: true }, am)
    if (!mit.ok) throw new Error(mit.grund)
    expect(mit.link).toMatch(new RegExp(`^https://kornblume\\.semmelpost\\.test/b2b/${mit.id}\\?k=`))
    expect(await mails()).toMatchObject([{ to: 'kueche@hotel.test', message: { subject: 'Your order link for Backstube Kornblume', text: expect.stringContaining(mit.link!) } }])
  })
  it('nur mit dem Recht „firmen“', async () => {
    const nein = { ok: false, grund: 'nicht-erlaubt' }
    for (const wer of ['helfer', 'fremd']) {
      expect(await speichereFirma(db, wer, { baeckereiId: id, firma: FIRMA }, am)).toEqual(nein)
      expect(await erneuereFirmenLink(db, wer, { baeckereiId: id, id: firmaId }, am)).toEqual(nein)
      expect(await loescheFirma(db, wer, { baeckereiId: id, id: firmaId })).toEqual(nein)
    }
  })
  it('Ändern behält Link und Bäckerei und weist falsche Angaben ab', async () => {
    expect(await speichere({ name: 'Hotel Neu' })).toEqual({ ok: true, id: firmaId })
    expect(await sieheFirma(db, firmaId, schluessel, FR_27)).toMatchObject({ name: 'Hotel Neu' })
    expect(await speichere({ orte: [] })).toEqual({ ok: false, grund: 'firma-orte' })
  })
  it('ein neuer Link macht den alten ungültig', async () => {
    const e = await erneuereFirmenLink(db, 'inhaber', { baeckereiId: id, id: firmaId, senden: true }, am)
    if (!e.ok) throw new Error(e.grund)
    expect(await sieheFirma(db, firmaId, schluessel, FR_27)).toBeNull()
    expect(await will({ semmel: 1 })).toEqual({ ok: false, grund: 'nicht-gefunden' })
    expect(await sieheFirma(db, firmaId, e.link!.split('?k=')[1], FR_27)).not.toBeNull()
    expect(await mails()).toHaveLength(1)
  })
  it('Löschen nimmt den Link, die Bestellungen bleiben', async () => {
    await will({ semmel: 50 })
    expect(await loescheFirma(db, 'inhaber', { baeckereiId: id, id: firmaId })).toEqual({ ok: true, id: firmaId })
    expect(await sieheFirma(db, firmaId, schluessel, FR_27)).toBeNull()
    expect(await bestellungen()).toMatchObject([{ status: 'neu', firmaName: 'Hotel Probe' }])
  })
})

describe('Bestellblatt einer Firma', () => {
  it('zeigt nur ihre Produkte zu ihren Preisen und ihre Liefertage', async () => {
    const a = (await sieheFirma(db, firmaId, schluessel, FR_27))!
    expect(a).toMatchObject({ baeckereiName: 'Backstube Kornblume', zustand: 'offen', bestellungen: [] })
    expect(a.produkte.map((p) => [p.id, p.preis, p.hoechstens])).toEqual([['semmel', 0.45, 200], ['kipferl', 1.2, null]])
    // Bis 12 Uhr am Vortag, auch unter der Woche, obwohl der Zettel nur am Wochenende liefert.
    expect(a.tage.slice(0, 3)).toEqual([
      { tag: '2026-11-28', schluss: '2026-11-27T12:00' }, { tag: '2026-11-29', schluss: '2026-11-28T12:00' }, { tag: '2026-11-30', schluss: '2026-11-29T12:00' },
    ])
    expect(JSON.stringify(a)).not.toMatch(/zugangHash|Hintereingang|ATU/)
  })
  it('falscher Schlüssel, fremde Pfade: nichts', async () => {
    for (const [f, s] of [[firmaId, 'falsch'], [firmaId, undefined], [`${firmaId}/x`, schluessel], ['gibtsnicht', schluessel]]) expect(await sieheFirma(db, f, s, FR_27)).toBeNull()
  })
  it('pausiert: nichts zu bestellen, aber die offenen Bestellungen bleiben sichtbar', async () => {
    await will({ semmel: 50 })
    await speichere({ aktiv: false })
    const a = (await sieheFirma(db, firmaId, schluessel, FR_27))!
    expect(a).toMatchObject({ zustand: 'pausiert', tage: [] })
    expect(a.bestellungen).toHaveLength(1)
    expect(await will({ semmel: 60 })).toEqual({ ok: false, grund: 'pausiert' })
  })
})

describe('Als Firma bestellen', () => {
  it('schreibt eine Bestellung auf Rechnung mit den Preisen der Firma, ohne die öffentliche Belegung zu berühren', async () => {
    await db.doc(`baeckereien/${id}`).update({ benachrichtigung: { bestellungen: true, email: 'backstube@kornblume.test' } })
    expect(await will({ semmel: 150, kipferl: 20 }, { hinweis: 'Brunch' })).toMatchObject({ ok: true, art: 'neu' })
    expect(await bestellungen()).toMatchObject([{
      baeckereiId: id, firmaId, firmaOrt: 'kueche', zahlung: 'rechnung', zwischensumme: 91.5, lieferung: 0, gesamt: 91.5, zeit: '5:30', status: 'neu',
      kunde: { name: 'Hotel Probe – Küche', email: 'kueche@hotel.test' }, lieferhinweis: 'Hintereingang', hinweis: 'Brunch', bestellschluss: '2026-11-27T12:00', zugangHash: null,
    }])
    // 150 Semmeln bei einem öffentlichen Kontingent von 50: Das eine hat mit dem anderen nichts zu tun.
    expect((await db.collection('belegung').get()).size).toBe(0)
    const m = await mails()
    expect(m.map((x) => x.to).sort()).toEqual(['backstube@kornblume.test', 'kueche@hotel.test'])
    const anFirma = m.find((x) => x.to === 'kueche@hotel.test')!.message.text as string
    expect(anFirma).toContain('Diese E-Mail ist keine Rechnung')
    expect(anFirma).not.toContain('an der Tür')
    expect(anFirma).toContain(`/b2b/${firmaId}?k=${schluessel}`)
    expect(m.find((x) => x.to === 'backstube@kornblume.test')!.message.text).toContain('auf Rechnung')
  })
  it('nochmal absenden ändert nur etwas, wenn sich etwas ändert; leer storniert', async () => {
    const a = await will({ semmel: 50 })
    expect(await will({ semmel: 50 })).toMatchObject({ ok: true, art: 'gleich' })
    expect(await mails()).toHaveLength(1)
    const b = await will({ semmel: 80 })
    expect(b).toMatchObject({ ok: true, art: 'geaendert', nummer: a.ok && a.nummer })
    expect(await will({})).toMatchObject({ ok: true, art: 'storniert' })
    expect(await will({})).toEqual({ ok: false, grund: 'korb-leer' })
    expect(await bestellungen()).toMatchObject([{ status: 'storniert', storniertVon: 'kunde' }])
    // Selbst storniert: wieder bestellen geht, in derselben Bestellung.
    expect(await will({ semmel: 10 })).toMatchObject({ ok: true, art: 'neu' })
    expect(await bestellungen()).toMatchObject([{ status: 'neu', gesamt: 4.5, storniertVon: null }])
  })
  it('zwei gleichzeitige Klicks ergeben eine Bestellung', async () => {
    await Promise.all([will({ semmel: 50 }), will({ semmel: 50 })])
    expect(await bestellungen()).toHaveLength(1)
    expect(await mails()).toHaveLength(1)
  })
  it('die Höchstmenge gilt je Tag über alle Orte', async () => {
    expect(await will({ semmel: 150 })).toMatchObject({ ok: true })
    expect(await will({ semmel: 51 }, { ort: 'filiale' })).toEqual({ ok: false, grund: 'zu-wenig', produkte: ['semmel'] })
    expect(await will({ semmel: 50, kipferl: 900 }, { ort: 'filiale' })).toMatchObject({ ok: true })
    expect(await will({ semmel: 200 }, { ort: 'filiale', liefertag: '2026-11-30' })).toMatchObject({ ok: true })
    // Auch gleichzeitig: Beide Orte zusammen kommen nie über die Grenze.
    const e = await Promise.all([will({ semmel: 150 }, { liefertag: '2026-12-01' }), will({ semmel: 150 }, { liefertag: '2026-12-01', ort: 'filiale' })])
    expect(e.filter((x) => x.ok)).toHaveLength(1)
    // Senkt die Bäckerei die Grenze, darf weniger bestellt werden, aber nicht mehr.
    await speichere({ preise: [{ produktId: 'semmel', preis: 0.45, hoechstens: 20 }] })
    expect(await will({ semmel: 140 })).toMatchObject({ ok: true, art: 'geaendert' })
    expect(await will({ semmel: 141 })).toMatchObject({ ok: false, grund: 'zu-wenig' })
  })
  it('nur Produkte der Preisliste, nur eigene Orte, nur bestellbare Tage', async () => {
    expect(await will({ brot: 1 })).toEqual({ ok: false, grund: 'produkt-fehlt', produkte: ['brot'] })
    expect(await will({ semmel: 1 }, { ort: 'woanders' })).toMatchObject({ ok: false, grund: 'eingabe-ungueltig' })
    expect(await will({ semmel: 1 }, { liefertag: '2026-11-26' })).toMatchObject({ ok: false, grund: 'tag-nicht-bestellbar' })
    expect(await will({ semmel: 1 }, {}, { ...am, jetzt: new Date(Date.UTC(2026, 10, 27, 11, 0)) })).toMatchObject({ ok: false, grund: 'tag-nicht-bestellbar' })
    await db.doc(`baeckereiSeiten/${id}`).update({ 'einstellungen.geschlossen': [{ von: '2026-11-28', bis: '2026-11-28' }] })
    expect(await will({ semmel: 1 })).toMatchObject({ ok: false, grund: 'tag-nicht-bestellbar' })
    await db.doc(`baeckereiSeiten/${id}`).update({ kontakt: null })
    expect(await will({ semmel: 1 }, { liefertag: '2026-11-30' })).toEqual({ ok: false, grund: 'nicht-bereit' })
  })
  it('der bestellte Preis gilt weiter, ein niedrigerer neuer auch', async () => {
    await will({ semmel: 10, kipferl: 10 })
    await speichere({ preise: [{ produktId: 'semmel', preis: 0.5, hoechstens: null }, { produktId: 'kipferl', preis: 1, hoechstens: null }] })
    await will({ semmel: 20, kipferl: 20 })
    expect((await bestellungen())[0].positionen).toMatchObject([{ id: 'semmel', preis: 0.45 }, { id: 'kipferl', preis: 1 }])
    // Aus der Liste gefallen: bleibt in der alten Menge, mehr geht nicht.
    await speichere({ preise: [{ produktId: 'semmel', preis: 0.5, hoechstens: null }] })
    expect(await will({ semmel: 21, kipferl: 20 })).toMatchObject({ ok: true })
    expect(await will({ semmel: 21, kipferl: 21 })).toEqual({ ok: false, grund: 'produkt-fehlt', produkte: ['kipferl'] })
  })
  it('gepackt ist fix, und was die Bäckerei storniert hat, bleibt storniert', async () => {
    await will({ semmel: 10 })
    const ref = (await db.collection('bestellungen').get()).docs[0].ref
    await ref.update({ status: 'gepackt' })
    expect(await will({ semmel: 20 })).toEqual({ ok: false, grund: 'zu-spaet' })
    expect(await will({})).toEqual({ ok: false, grund: 'zu-spaet' })
    await ref.update({ status: 'neu' })
    await db.doc(`belegung/${id}_2026-11-28`).set({ baeckereiId: id, bestellungen: 3, stueck: { semmel: 12 } })
    expect(await storniere(db, ref.id, { uid: 'helfer' }, FR_27, am)).toMatchObject({ ok: true })
    // Die Plätze der Haushalte bleiben, wie sie waren.
    expect((await db.doc(`belegung/${id}_2026-11-28`).get()).data()).toMatchObject({ bestellungen: 3, stueck: { semmel: 12 } })
    expect((await mails()).some((m) => String(m.message.text).includes('kommt nicht auf die Rechnung') || String(m.message.text).includes('Sie kommt nicht auf die Rechnung'))).toBe(true)
    expect(await will({ semmel: 20 })).toEqual({ ok: false, grund: 'tag-storniert' })
  })
  it('Firmenbestellungen zählen nicht gegen die Grenze je E-Mail am Zettel', async () => {
    await speichere({ orte: ['a', 'b', 'c', 'd'].map((x) => ort(`ort${x}`, x)) })
    for (const x of ['a', 'b', 'c', 'd']) expect(await will({ semmel: 1 }, { ort: `ort${x}` })).toMatchObject({ ok: true })
    const daten = {
      name: 'Kim Probe', email: 'kueche@hotel.test', telefon: '', strasse: 'Hauptplatz', hausnummer: '5', stock: '', plz: '4020', hinweis: '', zeit: '7:00', zahlung: 'bar', abo: false, erinnern: false,
    }
    expect(await bestelle(db, { slug: 'kornblume', liefertag: '2026-11-28', korb: { semmel: 2 }, daten, sprache: 'de' }, am)).toMatchObject({ ok: true })
    // Und vom Zettel aus gibt es keine Rechnung.
    expect(await bestelle(db, { slug: 'kornblume', liefertag: '2026-11-28', korb: { semmel: 2 }, daten: { ...daten, zahlung: 'rechnung' }, sprache: 'de' }, am)).toMatchObject({ ok: false })
  })
})

describe('Gebäck nur für Firmen', () => {
  const blech = (mehr: Record<string, unknown> = {}) => db.doc(`baeckereien/${id}/produkte/blech`).set({
    name: 'Semmelblech', notiz: '60 Stück', preis: 24, form: 'semmel', kontingent: 0, allergene: ['A', 'G'], reihenfolge: 9, aktiv: true, nurFirmen: true, ...mehr,
  })
  const MIT_BLECH = { preise: [...FIRMA.preise, { produktId: 'blech', preis: 21.5, hoechstens: 3 }] }

  it('steht mit Allergenen am Bestellblatt, nach dem Gebäck vom Zettel, und ist zum Preis der Firma bestellbar', async () => {
    await blech()
    await speichere(MIT_BLECH)
    const s = await sieheFirma(db, firmaId, schluessel, FR_27)
    expect(s!.produkte.map((p) => p.id)).toEqual(['semmel', 'kipferl', 'blech'])
    expect(s!.produkte[2]).toEqual({ id: 'blech', name: 'Semmelblech', notiz: '60 Stück', allergene: ['A', 'G'], preis: 21.5, hoechstens: 3 })
    // Das Kontingent (hier 0) gilt nur am Zettel, die Höchstmenge der Firma schon.
    expect(await will({ blech: 4 })).toEqual({ ok: false, grund: 'zu-wenig', produkte: ['blech'] })
    expect(await will({ blech: 2 })).toMatchObject({ ok: true, art: 'neu' })
    expect((await bestellungen())[0]).toMatchObject({ positionen: [{ id: 'blech', name: 'Semmelblech', preis: 21.5, menge: 2 }], gesamt: 43 })
  })
  it('ohne Preis bei dieser Firma sieht und bekommt sie es nicht', async () => {
    await blech()
    expect(JSON.stringify(await sieheFirma(db, firmaId, schluessel, FR_27))).not.toContain('Semmelblech')
    expect(await will({ blech: 1 })).toEqual({ ok: false, grund: 'produkt-fehlt', produkte: ['blech'] })
  })
  it('pausiert ist es nicht bestellbar, Bestelltes bleibt', async () => {
    await blech()
    await speichere(MIT_BLECH)
    await will({ blech: 2 })
    await blech({ aktiv: false })
    expect((await sieheFirma(db, firmaId, schluessel, FR_27))!.produkte.map((p) => p.id)).toEqual(['semmel', 'kipferl'])
    expect(await will({ blech: 2, semmel: 5 })).toMatchObject({ ok: true, art: 'geaendert' })
    expect(await will({ blech: 3 })).toMatchObject({ ok: false, grund: 'produkt-fehlt' })
  })
  it('ein Haushalt bekommt es auch mit der richtigen ID nicht', async () => {
    await blech({ kontingent: 50 })
    await speichere(MIT_BLECH)
    const daten = {
      name: 'Kim Probe', email: 'kim@haushalt.test', telefon: '', strasse: 'Hauptplatz', hausnummer: '5', stock: '', plz: '4020', hinweis: '', zeit: '7:00', zahlung: 'bar', abo: false, erinnern: false,
    }
    const korb = (k: Record<string, number>) => bestelle(db, { slug: 'kornblume', liefertag: '2026-11-28', korb: k, daten, sprache: 'de' }, am)
    expect(await korb({ blech: 1 })).toMatchObject({ ok: false, grund: 'produkt-fehlt' })
    expect(await korb({ semmel: 5 })).toMatchObject({ ok: true })
  })
})
