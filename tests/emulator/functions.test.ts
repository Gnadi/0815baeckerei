import { deleteApp, initializeApp, type App } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { legeBaeckereiAn } from '../../functions/src/anlegen'
import { seiteAus, spiegeleSeite } from '../../functions/src/spiegel'
import { RECHTSTEXTE_VERSION } from '../../src/shared/recht'

// Die Logik der Cloud Functions gegen den Firestore-Emulator (npm run test:emulator).
const PROJEKT = 'demo-semmelpost'
let app: App
let db: Firestore

const EINGABE = { name: 'Backstube Kornblume', ort: 'Linz', slug: 'kornblume', sprache: 'de' }

async function leeren() {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJEKT}/databases/(default)/documents`, { method: 'DELETE' })
}

beforeAll(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Nur gegen den Emulator: npm run test:emulator')
  app = initializeApp({ projectId: PROJEKT }, 'functions-test')
  db = getFirestore(app)
})
afterAll(async () => { await deleteApp(app) })
beforeEach(leeren)

describe('legeBaeckereiAn', () => {
  it('legt Bäckerei, Adresse und Konto-Eintrag an', async () => {
    const e = await legeBaeckereiAn(db, 'u1', EINGABE)
    expect(e).toMatchObject({ ok: true, slug: 'kornblume' })
    if (!e.ok) return
    const b = (await db.doc(`baeckereien/${e.baeckereiId}`).get()).data()
    expect(b).toMatchObject({ name: 'Backstube Kornblume', slug: 'kornblume', inhaberUid: 'u1', mitglieder: { u1: 'inhaber' } })
    expect((await db.doc('subdomains/kornblume').get()).data()?.baeckereiId).toBe(e.baeckereiId)
    expect((await db.doc('konten/u1').get()).data()).toEqual({ baeckereien: { [e.baeckereiId]: { slug: 'kornblume', rolle: 'inhaber' } } })
    expect((await db.doc(`baeckereien/${e.baeckereiId}/team/u1`).get()).data()).toMatchObject({ rolle: 'inhaber' })
  })

  it('hält fest, welcher Fassung der Rechtstexte zugestimmt wurde', async () => {
    const jetzt = new Date('2026-12-19T09:00:00Z')
    const e = await legeBaeckereiAn(db, 'u1', { ...EINGABE, zustimmung: RECHTSTEXTE_VERSION }, jetzt)
    if (!e.ok) throw new Error(e.grund)
    const b = (await db.doc(`baeckereien/${e.baeckereiId}`).get()).data()!
    expect(b.zustimmung.version).toBe(RECHTSTEXTE_VERSION)
    expect(b.zustimmung.am.toDate()).toEqual(jetzt)
    expect(b.zustimmung.uid).toBe('u1')
    // Die Zustimmung ist intern: Auf die öffentliche Seite kommt sie nicht.
    expect(seiteAus(b, [])).not.toHaveProperty('zustimmung')
    // Ebenso die Touren: Sie verraten, in welchen Straßen die Kundschaft wohnt.
    expect(seiteAus({ ...b, touren: [{ id: 't', name: 'Nord', strassen: ['4020 Hauptstraße'] }] }, [])).not.toHaveProperty('touren')
    expect(seiteAus({ ...b, routeBerechnen: false }, [])).not.toHaveProperty('routeBerechnen')
  })

  it('vergibt eine Adresse nur einmal', async () => {
    await legeBaeckereiAn(db, 'u1', EINGABE)
    expect(await legeBaeckereiAn(db, 'u2', EINGABE)).toEqual({ ok: false, grund: 'adresse-vergeben' })
  })

  it('auch nicht, wenn zwei gleichzeitig dieselbe wollen', async () => {
    const ergebnisse = await Promise.all(['u1', 'u2', 'u3', 'u4'].map((uid) => legeBaeckereiAn(db, uid, EINGABE)))
    expect(ergebnisse.filter((e) => e.ok)).toHaveLength(1)
    expect((await db.collection('baeckereien').get()).size).toBe(1)
  })

  it('ein Konto gründet nur eine Bäckerei – auch mit altem Konto-Eintrag', async () => {
    await db.doc('konten/alt').set({ baeckereiId: 'b0', slug: 'frueher', rolle: 'inhaber' })
    expect(await legeBaeckereiAn(db, 'alt', { ...EINGABE, slug: 'neu' })).toEqual({ ok: false, grund: 'schon-eine-baeckerei' })
  })

  it('wer nur mitarbeitet, darf selbst eine Bäckerei gründen', async () => {
    await db.doc('konten/helfer').set({ baeckereien: { b0: { slug: 'frueher', rolle: 'mitarbeit' } } })
    const e = await legeBaeckereiAn(db, 'helfer', { ...EINGABE, slug: 'eigene' })
    expect(e.ok).toBe(true)
    expect(Object.keys((await db.doc('konten/helfer').get()).data()?.baeckereien ?? {})).toHaveLength(2)
  })

  it('ein Konto, eine Bäckerei', async () => {
    await legeBaeckereiAn(db, 'u1', EINGABE)
    expect(await legeBaeckereiAn(db, 'u1', { ...EINGABE, slug: 'zweite' })).toEqual({ ok: false, grund: 'schon-eine-baeckerei' })
  })

  it('prüft die Angaben, bevor etwas geschrieben wird', async () => {
    expect(await legeBaeckereiAn(db, 'u1', { ...EINGABE, slug: 'admin' })).toEqual({ ok: false, grund: 'adresse-reserviert' })
    expect(await legeBaeckereiAn(db, 'u1', { ...EINGABE, name: '' })).toEqual({ ok: false, grund: 'name-ungueltig' })
    expect((await db.collection('subdomains').get()).empty).toBe(true)
  })
})

describe('spiegeleSeite', () => {
  it('spiegelt nur öffentliche Felder und aktive Produkte in Reihenfolge', async () => {
    const e = await legeBaeckereiAn(db, 'u1', EINGABE)
    if (!e.ok) throw new Error(e.grund)
    const ref = db.doc(`baeckereien/${e.baeckereiId}`)
    await ref.collection('produkte').doc('b').set({ name: 'Brezel', preis: 1.2, reihenfolge: 2, form: 'brezel', kontingent: 10, allergene: ['A'], intern: 'geheim' })
    await ref.collection('produkte').doc('a').set({ name: 'Semmel', preis: 0.6, reihenfolge: 1, form: 'semmel', kontingent: 10, allergene: ['A'] })
    await ref.collection('produkte').doc('c').set({ name: 'Alt', preis: 1, reihenfolge: 3, aktiv: false })
    await ref.collection('produkte').doc('d').set({ name: 'Hotelblech', preis: 20, reihenfolge: 4, aktiv: true, nurFirmen: true })

    expect(await spiegeleSeite(db, e.baeckereiId)).toBe('gespiegelt')
    // Ein zweiter Trigger ohne Änderung schreibt nichts; eine Änderung schon.
    expect(await spiegeleSeite(db, e.baeckereiId)).toBe('unveraendert')
    await ref.collection('produkte').doc('a').update({ preis: 0.65 })
    expect(await spiegeleSeite(db, e.baeckereiId)).toBe('gespiegelt')
    await ref.collection('produkte').doc('a').update({ preis: 0.6 })
    expect(await spiegeleSeite(db, e.baeckereiId)).toBe('gespiegelt')
    // Private Felder mit echten Werten: Die Seite ist eine Allowlist, kein Filter auf bekannte Geheimnisse.
    await ref.update({
      benachrichtigung: { email: 'intern@kornblume.test', bestellungen: true }, rechte: { u2: ['bestellungen'] },
      einladungsEpoche: 3, adressWechsel: { anzahl: 1 }, zustimmung: { version: 1 }, kuenftig: 'geheim',
    })
    // Private Felder ändern die öffentliche Seite nicht – also wird auch nichts geschrieben.
    expect(await spiegeleSeite(db, e.baeckereiId)).toBe('unveraendert')
    const seite = (await db.doc(`baeckereiSeiten/${e.baeckereiId}`).get()).data()!
    expect(seite.name).toBe('Backstube Kornblume')
    expect(Object.keys(seite).sort()).toEqual([
      'einstellungen', 'farbe', 'gruss', 'kanaele', 'kontakt', 'logoUrl', 'name', 'ort', 'produkte', 'slug', 'sprache',
      'symbolUrl', 'ueberUns', 'unterschrift',
    ])
    expect(JSON.stringify(seite)).not.toContain('intern@kornblume.test')
    expect(JSON.stringify(seite)).not.toContain('Hotelblech')
    expect(seite.produkte.map((p: { id: string }) => p.id)).toEqual(['a', 'b'])
    expect(seite.produkte[1]).not.toHaveProperty('intern')
  })

  it('entfernt die Seite einer gelöschten Bäckerei', async () => {
    await db.doc('baeckereiSeiten/weg').set({ name: 'Alt' })
    expect(await spiegeleSeite(db, 'weg')).toBe('entfernt')
    expect((await db.doc('baeckereiSeiten/weg').get()).exists).toBe(false)
  })
})

describe('seiteAus', () => {
  it('lässt fehlende Texte weg und macht Einstellungen gültig', () => {
    const s = seiteAus({ name: 'X', mitglieder: { u: 'inhaber' } }, [])
    expect(Object.keys(s).sort()).toEqual(['einstellungen', 'farbe', 'kanaele', 'kontakt', 'logoUrl', 'name', 'produkte', 'symbolUrl'])
    expect(s.einstellungen.kapazitaet).toBe(40)
  })
  it('Logo-URL nur aus dem Pfad, Farbe lesbar gemacht', () => {
    const url = (pfad: string) => `https://speicher.test/${encodeURIComponent(pfad)}`
    const s = seiteAus({ name: 'X', auftritt: { logo: 'logos/b1/a.webp', farbe: '#f5d90a' } }, [], url)
    expect(s.logoUrl).toBe('https://speicher.test/logos%2Fb1%2Fa.webp')
    expect(s.farbe).not.toBe('#f5d90a')
    expect(seiteAus({ name: 'X', auftritt: { logo: 'logos/b1/a.webp', symbol: 'logos/b1/a-symbol.png', farbe: null } }, [], url).symbolUrl).toBe('https://speicher.test/logos%2Fb1%2Fa-symbol.png')
    expect(seiteAus({ name: 'X' }, [], url)).toMatchObject({ logoUrl: null, symbolUrl: null, farbe: null })
  })
  it('veröffentlicht nur gültige Kanal-Links, auch wenn die Regeln einen durchgelassen hätten', () => {
    expect(seiteAus({ name: 'X' }, []).kanaele).toEqual({ instagram: '', facebook: '', whatsapp: '', google: '' })
    expect(seiteAus({ name: 'X', kanaele: { instagram: 'https://instagram.com/k', facebook: 'javascript:alert(1)', whatsapp: 5, google: 'https://www.google.com/url?q=x', geheim: 'x' } }, []).kanaele)
      .toEqual({ instagram: 'https://instagram.com/k', facebook: '', whatsapp: '', google: '' })
  })
  it('veröffentlicht das Impressum gekürzt, ohne Angaben als null', () => {
    expect(seiteAus({ name: 'X' }, []).kontakt).toBeNull()
    expect(seiteAus({ name: 'X', kontakt: { firma: ' Kornblume ', email: 'a@b.at', geheim: 'nein' } }, []).kontakt).toEqual({
      firma: 'Kornblume', strasse: '', plz: '', ort: '', telefon: '', email: 'a@b.at', uid: '', firmenbuch: '', behoerde: '',
    })
  })
  it('lässt kaputte Produkte und Bereiche weg', () => {
    const s = seiteAus({ name: 'X', einstellungen: { zeitfenster: ['7:00', 'nie'] } }, [
      { id: 'a', daten: { name: 'Semmel', preis: 0.6 } },
      { id: 'b', daten: { name: '', preis: 1 } },
    ])
    expect(s.einstellungen.zeitfenster).toEqual(['7:00'])
    expect(s.produkte.map((p) => p.id)).toEqual(['a'])
  })
})
