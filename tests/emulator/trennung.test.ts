import { deleteApp, initializeApp, type App } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { aendereAboAlsBaeckerei } from '../../functions/src/abo'
import { aendereAdresse } from '../../functions/src/adresse'
import { legeBaeckereiAn } from '../../functions/src/anlegen'
import { storniere } from '../../functions/src/bestellung'
import { trageEin } from '../../functions/src/eintragen'
import { spiegeleSeite } from '../../functions/src/spiegel'
import { aendereMitglied, entferneMitglied, ladeEin, nimmAn, zieheEinladungZurueck } from '../../functions/src/team'
import { loescheBaeckerei } from '../../functions/src/loeschen'
import { kundendatenAuskunft, loescheKundendaten } from '../../functions/src/kundendaten'
import type { Ablage } from '../../functions/src/fotos'
import { IMPRESSUM } from './impressum'

// Die wichtigste Grenze der Functions: Eine Bäckerei liest und ändert nichts von einer anderen. „nachbar“ ist
// Inhaberin ihrer eigenen Bäckerei und hat dort alle Rechte; jede Function muss trotzdem an der Bäckerei
// „kornblume“ scheitern und darf dort nichts verändern. Die Functions laufen mit Admin-Rechten, an den Regeln
// vorbei – deshalb prüft jede selbst, und dieser Test sieht nach. Fotos und Logo: tests/emulator/fotos.test.ts.
const PROJEKT = 'demo-semmelpost'
const FREITAG_ABEND = new Date(Date.UTC(2026, 10, 27, 17, 30))
const URL = (slug: string) => `https://${slug}.semmelpost.test`
const am = { url: URL, jetzt: FREITAG_ABEND }

let app: App
let db: Firestore
let kornblume: string
let nachbar: string
let bestellung: string
let abo: string
let einladung: string

const EINSTELLUNGEN = {
  liefertage: [0, 1, 2, 3, 4, 5, 6], bestellschluss: { tageVorher: 1, uhrzeit: '18:00' }, backbeginn: '3:00',
  zeitfenster: ['6:30', '7:00'], fensterMinuten: 30, liefergebuehr: 2, gratisAb: 20, kapazitaet: 30,
  kartenzahlung: false, liefergebiet: { plz: ['4020'], strassen: [] }, vorausTage: 4,
}
const seite = (name: string, slug: string) => ({
  name, slug, einstellungen: EINSTELLUNGEN, kontakt: IMPRESSUM,
  produkte: [{ id: 'semmel', name: 'Kaisersemmel', notiz: '', preis: 0.6, form: 'semmel', kontingent: 50, allergene: ['A'] }],
})
const eintrag = (baeckereiId: string, mehr: Record<string, unknown> = {}) => ({
  baeckereiId, liefertag: '2026-11-28', korb: { semmel: 4 }, sprache: 'de',
  daten: {
    name: 'Frau Huber', email: 'huber@beispiel.test', telefon: '', strasse: 'Hauptstraße', hausnummer: '3', stock: '', plz: '4020',
    hinweis: '', zeit: '7:00', zahlung: 'bar', abo: true, erinnern: true,
  },
  ...mehr,
})
const ich = (uid: string) => ({ uid, email: `${uid}@beispiel.test`, bestaetigt: true })

/** Alles, was zu „kornblume“ gehört, als Schnappschuss – nach jedem Versuch muss er gleich sein. */
async function stand() {
  const [b, team, best, a, e, sub, konto] = await Promise.all([
    db.doc(`baeckereien/${kornblume}`).get(),
    db.collection(`baeckereien/${kornblume}/team`).get(),
    db.doc(`bestellungen/${bestellung}`).get(),
    db.doc(`abos/${abo}`).get(),
    db.doc(`einladungen/${einladung}`).get(),
    db.doc('subdomains/kornblume').get(),
    db.doc('konten/inhaber').get(),
  ])
  return {
    baeckerei: b.data(), team: team.docs.map((d) => [d.id, d.data()]), bestellung: best.data(), abo: a.data(),
    einladung: e.data(), adresse: sub.data(), konto: konto.data(),
  }
}

beforeAll(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Nur gegen den Emulator: npm run test:emulator')
  app = initializeApp({ projectId: PROJEKT }, 'trennung-test')
  db = getFirestore(app)
})
afterAll(async () => { await deleteApp(app) })

beforeEach(async () => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJEKT}/databases/(default)/documents`, { method: 'DELETE' })
  const a = await legeBaeckereiAn(db, 'inhaber', { name: 'Backstube Kornblume', ort: 'Linz', slug: 'kornblume', sprache: 'de' }, new Date(), 'inhaber@beispiel.test')
  const b = await legeBaeckereiAn(db, 'nachbar', { name: 'Bäckerei Nachbar', ort: 'Wels', slug: 'nachbar', sprache: 'de' }, new Date(), 'nachbar@beispiel.test')
  if (!a.ok || !b.ok) throw new Error('anlegen')
  kornblume = a.baeckereiId
  nachbar = b.baeckereiId
  await db.doc(`baeckereiSeiten/${kornblume}`).set(seite('Backstube Kornblume', 'kornblume'))
  await db.doc(`baeckereiSeiten/${nachbar}`).set(seite('Bäckerei Nachbar', 'nachbar'))

  const e = await trageEin(db, 'inhaber', eintrag(kornblume), am)
  if (!e.ok || !e.abo) throw new Error('eintragen')
  bestellung = e.id
  abo = e.abo.id
  const l = await ladeEin(db, ich('inhaber'), { baeckereiId: kornblume, email: 'neu@beispiel.test', rolle: 'mitarbeit', rechte: ['bestellungen'] }, { url: URL, token: () => 'schluessel-kornblume' })
  if (!l.ok) throw new Error('einladen')
  einladung = l.id
})

describe('Trennung der Bäckereien in den Functions', () => {
  it('Gegenprobe: bei der eigenen Bäckerei geht es', async () => {
    expect(await trageEin(db, 'nachbar', eintrag(nachbar), am)).toMatchObject({ ok: true })
  })

  it('keine Bestellung und kein Abo bei der anderen eintragen', async () => {
    const vorher = await stand()
    expect(await trageEin(db, 'nachbar', eintrag(kornblume), am)).toMatchObject({ ok: false, grund: 'nicht-erlaubt' })
    expect(await stand()).toEqual(vorher)
    expect((await db.collection('bestellungen').where('baeckereiId', '==', kornblume).get()).size).toBe(1)
  })

  it('fremde Bestellungen und Abos nicht stornieren, pausieren oder kündigen', async () => {
    const vorher = await stand()
    expect(await storniere(db, bestellung, { uid: 'nachbar' }, FREITAG_ABEND, am)).toEqual({ ok: false, grund: 'nicht-gefunden' })
    for (const aktion of [{ art: 'kuendigen' }, { art: 'pausieren', bis: '2026-12-31' }, { art: 'fortsetzen' }, { art: 'aendern', korb: { semmel: 1 }, zeit: '7:00' }]) {
      expect(await aendereAboAlsBaeckerei(db, 'nachbar', abo, aktion, am)).toEqual({ ok: false, grund: 'nicht-gefunden' })
    }
    expect(await stand()).toEqual(vorher)
  })

  it('nicht ins andere Team: nicht einladen, keine Rollen, niemanden entfernen, keine Einladung zurückziehen', async () => {
    const vorher = await stand()
    expect(await ladeEin(db, ich('nachbar'), { baeckereiId: kornblume, email: 'nachbar@beispiel.test', rolle: 'inhaber' }, { url: URL })).toEqual({ ok: false, grund: 'nicht-erlaubt' })
    expect(await aendereMitglied(db, ich('nachbar'), { baeckereiId: kornblume, uid: 'nachbar', rolle: 'inhaber' })).toEqual({ ok: false, grund: 'nicht-erlaubt' })
    expect(await aendereMitglied(db, ich('nachbar'), { baeckereiId: kornblume, uid: 'inhaber', rolle: 'mitarbeit' })).toEqual({ ok: false, grund: 'nicht-erlaubt' })
    expect(await entferneMitglied(db, ich('nachbar'), { baeckereiId: kornblume, uid: 'inhaber' })).toEqual({ ok: false, grund: 'nicht-erlaubt' })
    expect(await zieheEinladungZurueck(db, ich('nachbar'), { baeckereiId: kornblume, id: einladung })).toEqual({ ok: false, grund: 'nicht-erlaubt' })
    // „Selbst austreten“ umgeht die Rechte – aber nur, wer dort Mitglied ist.
    expect(await entferneMitglied(db, ich('nachbar'), { baeckereiId: kornblume, uid: 'nachbar' })).toMatchObject({ ok: false })
    // Über die eigene Bäckerei: Mitglieder und Einladungen der anderen sind dort nicht zu finden.
    expect(await aendereMitglied(db, ich('nachbar'), { baeckereiId: nachbar, uid: 'inhaber', rolle: 'mitarbeit' })).toEqual({ ok: false, grund: 'nicht-gefunden' })
    expect(await entferneMitglied(db, ich('nachbar'), { baeckereiId: nachbar, uid: 'inhaber' })).toEqual({ ok: false, grund: 'nicht-gefunden' })
    expect(await zieheEinladungZurueck(db, ich('nachbar'), { baeckereiId: nachbar, id: einladung })).toEqual({ ok: false, grund: 'nicht-gefunden' })
    // Und eine Einladung der anderen, die nicht ihr gilt, löst sie nicht ein.
    expect(await nimmAn(db, ich('nachbar'), 'schluessel-kornblume')).toEqual({ ok: false, grund: 'falsche-email' })
    expect(await stand()).toEqual(vorher)
  })

  it('die Adresse der anderen weder ändern noch übernehmen', async () => {
    const vorher = await stand()
    expect(await aendereAdresse(db, { uid: 'nachbar' }, { baeckereiId: kornblume, slug: 'uebernommen' })).toEqual({ ok: false, grund: 'nicht-erlaubt' })
    expect(await aendereAdresse(db, { uid: 'nachbar' }, { baeckereiId: nachbar, slug: 'kornblume' })).toEqual({ ok: false, grund: 'adresse-vergeben' })
    expect(await stand()).toEqual(vorher)
    expect((await db.doc('subdomains/uebernommen').get()).exists).toBe(false)
  })

  it('keine Umwege über Pfade in der ID', async () => {
    const vorher = await stand()
    for (const id of [`${kornblume}/produkte/x`, `${nachbar}/../${kornblume}`, `../baeckereien/${kornblume}`, '']) {
      expect(await trageEin(db, 'nachbar', eintrag(id), am)).toMatchObject({ ok: false })
      expect(await aendereAdresse(db, { uid: 'nachbar' }, { baeckereiId: id, slug: 'uebernommen' })).toEqual({ ok: false, grund: 'eingabe-ungueltig' })
      expect(await ladeEin(db, ich('nachbar'), { baeckereiId: id, email: 'x@beispiel.test', rolle: 'inhaber' }, { url: URL })).toEqual({ ok: false, grund: 'eingabe-ungueltig' })
      expect(await aendereMitglied(db, ich('nachbar'), { baeckereiId: id, uid: 'inhaber', rolle: 'mitarbeit' })).toEqual({ ok: false, grund: 'eingabe-ungueltig' })
      expect(await entferneMitglied(db, ich('nachbar'), { baeckereiId: id, uid: 'inhaber' })).toEqual({ ok: false, grund: 'eingabe-ungueltig' })
      expect(await zieheEinladungZurueck(db, ich('nachbar'), { baeckereiId: id, id: einladung })).toEqual({ ok: false, grund: 'eingabe-ungueltig' })
    }
    expect(await stand()).toEqual(vorher)
  })

  it('keine Auskunft über die Kundschaft der anderen und nichts davon löschen', async () => {
    const vorher = await stand()
    const frage = { baeckereiId: kornblume, email: 'huber@beispiel.test' }
    expect(await kundendatenAuskunft(db, { uid: 'nachbar' }, frage)).toEqual({ ok: false, grund: 'nicht-erlaubt' })
    expect(await loescheKundendaten(db, { uid: 'nachbar' }, frage, FREITAG_ABEND)).toEqual({ ok: false, grund: 'nicht-erlaubt' })
    // In der eigenen Bäckerei findet sie die fremde Kundin nicht.
    expect(await kundendatenAuskunft(db, { uid: 'nachbar' }, { ...frage, baeckereiId: nachbar })).toEqual({ ok: true, bestellungen: [], abos: [] })
    expect(await kundendatenAuskunft(db, { uid: 'nachbar' }, { ...frage, baeckereiId: `${nachbar}/../${kornblume}` })).toEqual({ ok: false, grund: 'eingabe-ungueltig' })
    expect(await stand()).toEqual(vorher)
  })

  it('die andere Bäckerei nicht löschen – auch nicht mit ihrer Adresse als Bestätigung', async () => {
    const geloescht: string[] = []
    const ablage: Ablage = {
      lade: async () => null, speichere: async () => false,
      liste: async (ordner) => [{ pfad: `${ordner}/0.jpg`, id: 'x', angelegt: 0 }],
      loesche: async (pfad) => { geloescht.push(pfad) },
    }
    const vorher = await stand()
    expect(await loescheBaeckerei(db, ablage, { uid: 'nachbar' }, { baeckereiId: kornblume, slug: 'kornblume' }, FREITAG_ABEND)).toEqual({ ok: false, grund: 'nicht-erlaubt' })
    expect(await loescheBaeckerei(db, ablage, { uid: 'nachbar' }, { baeckereiId: `${nachbar}/../${kornblume}`, slug: 'kornblume' }, FREITAG_ABEND)).toEqual({ ok: false, grund: 'eingabe-ungueltig' })
    expect(await stand()).toEqual(vorher)
    expect((await db.doc(`baeckereiSeiten/${kornblume}`).get()).exists).toBe(true)
    expect(geloescht).toEqual([])
    // Gegenprobe: Die eigene löscht sie, und dabei bleibt von „kornblume“ alles stehen.
    expect(await loescheBaeckerei(db, ablage, { uid: 'nachbar' }, { baeckereiId: nachbar, slug: 'nachbar' }, FREITAG_ABEND)).toEqual({ ok: true })
    expect(await stand()).toEqual(vorher)
    expect(geloescht.every((p) => p.includes(`/${nachbar}/`))).toBe(true)
  })

  it('der öffentliche Zettel zeigt nie das Logo der anderen', async () => {
    // Die Regeln lassen so einen Pfad gar nicht zu (regeln.test.ts); der Spiegel prüft trotzdem selbst.
    await db.doc(`baeckereien/${nachbar}`).update({ auftritt: { logo: `logos/${kornblume}/logo.webp`, symbol: `logos/${kornblume}/s.png`, farbe: null } })
    await spiegeleSeite(db, nachbar, (pfad) => `https://bilder.test/${pfad}`)
    expect((await db.doc(`baeckereiSeiten/${nachbar}`).get()).data()).toMatchObject({ logoUrl: null, symbolUrl: null })
    await db.doc(`baeckereien/${nachbar}`).update({ auftritt: { logo: `logos/${nachbar}/logo.webp`, farbe: null } })
    await spiegeleSeite(db, nachbar, (pfad) => `https://bilder.test/${pfad}`)
    expect((await db.doc(`baeckereiSeiten/${nachbar}`).get()).data()?.logoUrl).toBe(`https://bilder.test/logos/${nachbar}/logo.webp`)
  })
})
