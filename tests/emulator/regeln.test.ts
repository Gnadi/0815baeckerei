import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, setDoc, updateDoc, where } from 'firebase/firestore'
import { deleteApp, initializeApp, type App } from 'firebase-admin/app'
import { getFirestore as adminFirestore } from 'firebase-admin/firestore'
import { readFileSync } from 'node:fs'
import { legeBaeckereiAn } from '../../functions/src/anlegen'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import { MAX_TOUREN } from '../../src/lib/touren'
import { GRENZEN, GRENZEN_KONTAKT } from '../../src/shared/neueBaeckerei'
import { GRENZEN_EINSTELLUNGEN, GRENZEN_PRODUKT } from '../../src/shared/pruefen'

// Läuft nur gegen den Firestore-Emulator: npm run test:emulator
let env: RulesTestEnvironment

const EINSTELLUNGEN = {
  liefertage: [6, 0], bestellschluss: { tageVorher: 1, uhrzeit: '18:00' }, backbeginn: '3:00',
  zeitfenster: ['6:30', '7:00'], fensterMinuten: 30, liefergebuehr: 2, gratisAb: 20, kapazitaet: 30,
  kartenzahlung: false, liefergebiet: { plz: ['4020'], strassen: [] }, vorausTage: 4,
}
const PRODUKT = { name: 'Semmel', notiz: 'resch', preis: 0.6, form: 'semmel', kontingent: 100, allergene: ['A'], reihenfolge: 1, aktiv: true }

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-semmelpost',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  })
})

afterAll(async () => { await env?.cleanup() })

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'subdomains/kornblume'), { baeckereiId: 'b1' })
    await setDoc(doc(db, 'baeckereiSeiten/b1'), { name: 'Backstube Kornblume' })
    await setDoc(doc(db, 'baeckereien/b1'), {
      name: 'Backstube Kornblume', ort: 'Linz', slug: 'kornblume', sprache: 'de', gruss: '', unterschrift: 'Kornblume', ueberUns: '',
      inhaberUid: 'inhaber', mitglieder: { inhaber: 'inhaber', helfer: 'mitarbeit', leser: 'mitarbeit' },
      rechte: { helfer: ['bestellungen', 'sortiment'] }, einstellungen: EINSTELLUNGEN,
    })
    await setDoc(doc(db, 'konten/inhaber'), { baeckereien: { b1: { slug: 'kornblume', rolle: 'inhaber' } } })
  })
})

describe('subdomains', () => {
  it('jede:r darf eine Adresse einzeln nachschlagen', async () => {
    await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'subdomains/kornblume')))
  })
  it('niemand darf alle Adressen auflisten', async () => {
    await assertFails(getDocs(collection(env.unauthenticatedContext().firestore(), 'subdomains')))
    await assertFails(getDocs(collection(env.authenticatedContext('u1').firestore(), 'subdomains')))
  })
  it('niemand darf eine Adresse vom Browser aus anlegen, übernehmen oder löschen', async () => {
    const db = env.authenticatedContext('u1', { email_verified: true }).firestore()
    await assertFails(setDoc(doc(db, 'subdomains/neu'), { baeckereiId: 'b2' }))
    await assertFails(setDoc(doc(db, 'subdomains/kornblume'), { baeckereiId: 'b2' }))
    await assertFails(deleteDoc(doc(db, 'subdomains/kornblume')))
  })
})

describe('baeckereiSeiten', () => {
  it('jede:r darf die Seite einer Bäckerei lesen', async () => {
    await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'baeckereiSeiten/b1')))
  })
  it('aber nicht alle auflisten und nicht schreiben', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertFails(getDocs(collection(db, 'baeckereiSeiten')))
    await assertFails(setDoc(doc(db, 'baeckereiSeiten/b1'), { name: 'Übernommen' }))
  })
})

describe('baeckereien', () => {
  const inhaber = () => env.authenticatedContext('inhaber', { email_verified: true }).firestore()
  const fremd = () => env.authenticatedContext('fremd', { email_verified: true }).firestore()

  it('Mitglieder lesen ihre Bäckerei, sonst niemand', async () => {
    await assertSucceeds(getDoc(doc(inhaber(), 'baeckereien/b1')))
    await assertFails(getDoc(doc(fremd(), 'baeckereien/b1')))
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'baeckereien/b1')))
    await assertFails(getDocs(collection(inhaber(), 'baeckereien')))
  })
  it('Mitglieder ändern die Stammdaten', async () => {
    await assertSucceeds(updateDoc(doc(inhaber(), 'baeckereien/b1'), { gruss: 'Neu: Kipferl!', ueberUns: 'Seit 1950.', sprache: 'en', name: 'Kornblume' }))
  })
  it('aber nicht zu lang, zu kurz oder mit falscher Sprache', async () => {
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { name: 'K' }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { gruss: 'x'.repeat(501) }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { sprache: 'fr' }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { ueberUns: 42 }))
  })
  it('Mitglieder, Adresse und Inhaber:in ändert der Browser nicht', async () => {
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { mitglieder: { inhaber: 'inhaber', fremd: 'inhaber' } }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { slug: 'andere' }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { adressWechsel: [] }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { inhaberUid: 'fremd' }))
  })
  it('Mitglieder ändern gültige Einstellungen', async () => {
    await assertSucceeds(updateDoc(doc(inhaber(), 'baeckereien/b1'), { einstellungen: { ...EINSTELLUNGEN, liefertage: [1, 2, 3, 4, 5, 6], kartenzahlung: true, gratisAb: null } }))
    await assertSucceeds(updateDoc(doc(inhaber(), 'baeckereien/b1'), { einstellungen: { ...EINSTELLUNGEN, liefergebuehr: 2.5 } }))
  })
  it('Begrenzung: 0 heißt unbegrenzt, die Anzeige der Plätze ist ein optionales Ja/Nein', async () => {
    await assertSucceeds(updateDoc(doc(inhaber(), 'baeckereien/b1'), { einstellungen: { ...EINSTELLUNGEN, kapazitaet: 0 } }))
    await assertSucceeds(updateDoc(doc(inhaber(), 'baeckereien/b1'), { einstellungen: { ...EINSTELLUNGEN, kapazitaet: 20, plaetzeZeigen: false } }))
    await assertSucceeds(updateDoc(doc(inhaber(), 'baeckereien/b1'), { einstellungen: { ...EINSTELLUNGEN, plaetzeZeigen: true } }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { einstellungen: { ...EINSTELLUNGEN, kapazitaet: -1 } }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { einstellungen: { ...EINSTELLUNGEN, plaetzeZeigen: 'ja' } }))
  })
  it('Schließzeiten sind optional und auf 50 begrenzt', async () => {
    const zu = { von: '2026-12-24', bis: '2026-12-26' }
    await assertSucceeds(updateDoc(doc(inhaber(), 'baeckereien/b1'), { einstellungen: { ...EINSTELLUNGEN, geschlossen: [zu] } }))
    await assertSucceeds(updateDoc(doc(inhaber(), 'baeckereien/b1'), { einstellungen: { ...EINSTELLUNGEN, geschlossen: [] } }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { einstellungen: { ...EINSTELLUNGEN, geschlossen: Array.from({ length: 51 }, () => zu) } }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { einstellungen: { ...EINSTELLUNGEN, geschlossen: 'Weihnachten' } }))
  })
  it('aber keine ungültigen', async () => {
    const falsch = [
      { kapazitaet: 9999 }, { kapazitaet: 2.5 }, { liefertage: [] }, { liefertage: [6, 6] }, { liefertage: [7] },
      { bestellschluss: { tageVorher: 1, uhrzeit: '25:00' } }, { backbeginn: 'früh' }, { zeitfenster: [] },
      { liefergebuehr: -1 }, { gratisAb: 'gratis' }, { kartenzahlung: 'ja' }, { vorausTage: 30 }, { geheim: true },
    ]
    for (const f of falsch) await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { einstellungen: { ...EINSTELLUNGEN, ...f } }))
    const { kapazitaet: _k, ...ohneKapazitaet } = EINSTELLUNGEN
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { einstellungen: ohneKapazitaet }))
  })
  it('Impressum: nur vollständig und mit gültiger E-Mail', async () => {
    const k = { firma: 'Kornblume e.U.', strasse: 'Gasse 1', plz: '4020', ort: 'Linz', telefon: '', email: 'hallo@kornblume.test', uid: '', firmenbuch: '', behoerde: '' }
    await assertSucceeds(updateDoc(doc(inhaber(), 'baeckereien/b1'), { kontakt: k }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { kontakt: { ...k, email: 'kaputt' } }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { kontakt: { ...k, firma: 'x'.repeat(121) } }))
    const { uid: _u, ...ohneUid } = k
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { kontakt: ohneUid }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { kontakt: { ...k, geheim: 'x' } }))
    // Mit echter Änderung: Dieselben Daten noch einmal zu schreiben, ändert nichts und ist erlaubt.
    await assertFails(updateDoc(doc(env.authenticatedContext('helfer').firestore(), 'baeckereien/b1'), { kontakt: { ...k, telefon: '0732 1' } }))
  })
  it('Auftritt: nur eigener Logo-Ordner und gültige Farbe, mit Recht', async () => {
    await assertSucceeds(updateDoc(doc(inhaber(), 'baeckereien/b1'), { auftritt: { logo: 'logos/b1/abc123.webp', farbe: '#2f6b4f' } }))
    await assertSucceeds(updateDoc(doc(inhaber(), 'baeckereien/b1'), { auftritt: { logo: null, farbe: null } }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { auftritt: { logo: 'logos/b2/abc.webp', farbe: null } }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { auftritt: { logo: 'https://boese.example/x.png', farbe: null } }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { auftritt: { logo: null, farbe: 'rot' } }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { auftritt: { logo: null } }))
    await assertSucceeds(updateDoc(doc(inhaber(), 'baeckereien/b1'), { auftritt: { logo: 'logos/b1/a.webp', farbe: null, symbol: 'logos/b1/a-symbol.png' } }))
    await assertSucceeds(updateDoc(doc(inhaber(), 'baeckereien/b1'), { auftritt: { logo: null, farbe: null, symbol: null } }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { auftritt: { logo: null, farbe: null, symbol: 'logos/b1/a.webp' } }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { auftritt: { logo: null, farbe: null, symbol: 'logos/b2/a.png' } }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { auftritt: { logo: null, farbe: null, symbol: null, extra: 1 } }))
    await assertFails(updateDoc(doc(env.authenticatedContext('helfer').firestore(), 'baeckereien/b1'), { auftritt: { logo: null, farbe: '#000000' } }))
  })
  it('Kanäle: nur Links des jeweiligen Anbieters, vollständig, mit Recht „auftritt“', async () => {
    const leer = { instagram: '', facebook: '', whatsapp: '', google: '' }
    const gut = { instagram: 'https://www.instagram.com/kornblume', facebook: 'https://facebook.com/kornblume', whatsapp: 'https://whatsapp.com/channel/0029VaAbC12345', google: 'https://g.page/r/CabcDEF123/review' }
    const schreibe = (kanaele: unknown, wer = inhaber()) => updateDoc(doc(wer, 'baeckereien/b1'), { kanaele })
    await assertSucceeds(schreibe(gut))
    await assertSucceeds(schreibe(leer))
    for (const falsch of [
      { instagram: 'http://instagram.com/k' }, { instagram: 'https://instagram.com.boese.example/k' }, { instagram: 'https://instagram.com@boese.example/k' },
      { instagram: 'javascript:alert(1)' }, { instagram: 'https://facebook.com/k' }, { facebook: 'https://instagram.com/k' },
      { whatsapp: 'https://wa.me/436761234567' }, { google: 'https://www.google.com/url?q=https://boese.example' },
      { instagram: `https://instagram.com/${'a'.repeat(200)}` }, { instagram: 5 }, { instagram: 'https://instagram.com/k y' },
    ]) await assertFails(schreibe({ ...leer, ...falsch }))
    const { google: _g, ...ohneGoogle } = leer
    await assertFails(schreibe(ohneGoogle))
    await assertFails(schreibe({ ...leer, geheim: 'x' }))
    await assertFails(schreibe(gut, env.authenticatedContext('helfer').firestore()))
    await assertFails(schreibe(gut, fremd()))
  })
  it('Mitglieder stellen die Benachrichtigung ein, aber nur gültig', async () => {
    await assertSucceeds(updateDoc(doc(inhaber(), 'baeckereien/b1'), { benachrichtigung: { email: 'backstube@kornblume.test', bestellungen: true } }))
    await assertSucceeds(updateDoc(doc(inhaber(), 'baeckereien/b1'), { benachrichtigung: { email: '', bestellungen: false } }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { benachrichtigung: { email: 'keine-adresse', bestellungen: true } }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { benachrichtigung: { email: 'a@b.at', bestellungen: 'ja' } }))
    await assertFails(updateDoc(doc(inhaber(), 'baeckereien/b1'), { benachrichtigung: { email: 'a@b.at', bestellungen: true, mehr: 1 } }))
  })
  it('Fremde ändern nichts', async () => {
    await assertFails(updateDoc(doc(fremd(), 'baeckereien/b1'), { gruss: 'Übernommen' }))
  })
  it('anlegen und löschen nur über die Function', async () => {
    await assertFails(setDoc(doc(fremd(), 'baeckereien/b2'), { name: 'Neu', mitglieder: { fremd: 'inhaber' } }))
    await assertFails(deleteDoc(doc(inhaber(), 'baeckereien/b1')))
  })
  it('Mitglieder pflegen das Sortiment', async () => {
    await assertSucceeds(setDoc(doc(inhaber(), 'baeckereien/b1/produkte/p1'), PRODUKT))
    await assertSucceeds(updateDoc(doc(inhaber(), 'baeckereien/b1/produkte/p1'), { preis: 0.65, aktiv: false }))
    await assertSucceeds(getDocs(collection(inhaber(), 'baeckereien/b1/produkte')))
    await assertSucceeds(deleteDoc(doc(inhaber(), 'baeckereien/b1/produkte/p1')))
  })
  it('nur gültige Produkte', async () => {
    const falsch = [
      { name: '' }, { preis: -1 }, { preis: '0,60' }, { form: 'torte' }, { kontingent: 1.5 },
      { allergene: ['A', 'A'] }, { allergene: ['Z'] }, { aktiv: 'ja' }, { geheim: 1 },
    ]
    for (const f of falsch) await assertFails(setDoc(doc(inhaber(), 'baeckereien/b1/produkte/p2'), { ...PRODUKT, ...f }))
  })
  it('nur für Firmen: ein Ja oder Nein, und es geht nicht aus Versehen verloren', async () => {
    const p = doc(inhaber(), 'baeckereien/b1/produkte/p1')
    await assertFails(setDoc(p, { ...PRODUKT, nurFirmen: 'ja' }))
    await assertSucceeds(setDoc(p, { ...PRODUKT, nurFirmen: true }))
    // Eine ältere Fassung der Seite schreibt das Feld nicht mit; das Produkt stünde danach auf dem Zettel.
    await assertFails(setDoc(p, { ...PRODUKT, aktiv: false }))
    await assertSucceeds(setDoc(p, { ...PRODUKT, nurFirmen: false }))
    await assertSucceeds(setDoc(p, PRODUKT))
    // Das private Sortiment liest nur das Team – auch nicht gezielt nach diesem Feld.
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'baeckereien/b1/produkte/p1'), { ...PRODUKT, nurFirmen: true }))
    for (const db of [fremd(), env.unauthenticatedContext().firestore()]) {
      await assertFails(getDocs(query(collection(db, 'baeckereien/b1/produkte'), where('nurFirmen', '==', true))))
    }
  })
  it('Fremde sehen und ändern das Sortiment nicht', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'baeckereien/b1/produkte/p1'), PRODUKT))
    await assertFails(getDoc(doc(fremd(), 'baeckereien/b1/produkte/p1')))
    await assertFails(getDocs(collection(fremd(), 'baeckereien/b1/produkte')))
    await assertFails(setDoc(doc(fremd(), 'baeckereien/b1/produkte/p3'), PRODUKT))
    await assertFails(deleteDoc(doc(fremd(), 'baeckereien/b1/produkte/p1')))
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'baeckereien/b1/produkte/p1')))
  })
})

// „Grenzen gibt es zweimal“ (AGENTS.md): Für jede Grenze aus src/shared gilt in firestore.rules „Maximum geht,
// eins mehr nicht“ (und beim Minimum umgekehrt). Laufen beide auseinander, schlägt das hier an statt in Produktion.
describe('Grenzen in Regeln und Shared-Code gleich', () => {
  const inhaber = () => env.authenticatedContext('inhaber', { email_verified: true }).firestore()
  const baeckerei = () => doc(inhaber(), 'baeckereien/b1')
  const randHalb = async (schreibe: (wert: unknown) => Promise<unknown>, gut: unknown[], schlecht: unknown[]) => {
    for (const w of gut) await assertSucceeds(schreibe(w))
    for (const w of schlecht) await assertFails(schreibe(w))
  }

  it('Stammdaten', async () => {
    for (const [feld, [min, max]] of Object.entries(GRENZEN)) {
      await randHalb((w) => updateDoc(baeckerei(), { [feld]: w }),
        [...(min > 0 ? ['x'.repeat(min)] : []), 'x'.repeat(max)],
        [...(min > 0 ? ['x'.repeat(min - 1)] : []), 'x'.repeat(max + 1)])
    }
  })
  it('Impressum', async () => {
    const k = { firma: '', strasse: '', plz: '', ort: '', telefon: '', email: '', uid: '', firmenbuch: '', behoerde: '' }
    for (const [feld, max] of Object.entries(GRENZEN_KONTAKT)) {
      const lang = (n: number) => feld === 'email' ? `${'a'.repeat(n - 7)}@b.test` : '1'.repeat(n)
      await randHalb((w) => updateDoc(baeckerei(), { kontakt: { ...k, [feld]: w } }), [lang(max)], [lang(max + 1)])
    }
  })
  it('Produkte', async () => {
    const schreibe = (feld: string) => (w: unknown) => setDoc(doc(inhaber(), 'baeckereien/b1/produkte/p1'), { ...PRODUKT, [feld]: w })
    const { name, notiz, preis, kontingent } = GRENZEN_PRODUKT
    await randHalb(schreibe('name'), ['x'.repeat(name[0]), 'x'.repeat(name[1])], ['x'.repeat(name[0] - 1), 'x'.repeat(name[1] + 1)])
    await randHalb(schreibe('notiz'), ['x'.repeat(notiz[1])], ['x'.repeat(notiz[1] + 1)])
    await randHalb(schreibe('preis'), [preis[0], preis[1]], [preis[0] - 0.01, preis[1] + 0.01])
    await randHalb(schreibe('kontingent'), [kontingent[0], kontingent[1]], [kontingent[0] - 1, kontingent[1] + 1])
  })
  it('Einstellungen', async () => {
    const G = GRENZEN_EINSTELLUNGEN
    const zahlFeld = (feld: 'fensterMinuten' | 'liefergebuehr' | 'gratisAb' | 'kapazitaet' | 'vorausTage', schritt = 1) =>
      randHalb((w) => updateDoc(baeckerei(), { einstellungen: { ...EINSTELLUNGEN, [feld]: w } }), [G[feld][0], G[feld][1]], [G[feld][0] - schritt, G[feld][1] + schritt])
    await zahlFeld('fensterMinuten')
    await zahlFeld('liefergebuehr', 0.01)
    await zahlFeld('gratisAb', 0.01)
    await zahlFeld('kapazitaet')
    await zahlFeld('vorausTage')
    await randHalb((w) => updateDoc(baeckerei(), { einstellungen: { ...EINSTELLUNGEN, bestellschluss: { tageVorher: w, uhrzeit: '18:00' } } }),
      [G.tageVorher[0], G.tageVorher[1]], [G.tageVorher[0] - 1, G.tageVorher[1] + 1])
    const zeiten = (n: number) => Array.from({ length: n }, (_, i) => `${String(Math.floor(i / 2) + 5).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)
    await randHalb((w) => updateDoc(baeckerei(), { einstellungen: { ...EINSTELLUNGEN, zeitfenster: w } }), [zeiten(G.zeitfenster[0]), zeiten(G.zeitfenster[1])], [[], zeiten(G.zeitfenster[1] + 1)])
    const plz = (n: number) => Array.from({ length: n }, (_, i) => String(1000 + i))
    const strassen = (n: number) => Array.from({ length: n }, (_, i) => `Gasse ${i}`)
    await randHalb((w) => updateDoc(baeckerei(), { einstellungen: { ...EINSTELLUNGEN, liefergebiet: { plz: w, strassen: [] } } }), [plz(G.plz[1])], [plz(G.plz[1] + 1)])
    await randHalb((w) => updateDoc(baeckerei(), { einstellungen: { ...EINSTELLUNGEN, liefergebiet: { plz: [], strassen: w } } }), [strassen(G.strassen[1])], [strassen(G.strassen[1] + 1)])
  })
})

// Die übrigen Fälle legen die Bäckerei von Hand an. Verlangten die Regeln einmal ein Feld, das legeBaeckereiAn nicht
// schreibt, scheiterte jede Änderung aus dem Browser – das fiele hier auf.
describe('eine Bäckerei, wie die Function sie anlegt', () => {
  let admin: App
  beforeAll(() => { admin = initializeApp({ projectId: 'demo-semmelpost' }, 'regeln-anlegen') })
  afterAll(async () => { await deleteApp(admin) })

  it('lässt sich als Inhaberin mit Regeln ändern', async () => {
    const e = await legeBaeckereiAn(adminFirestore(admin), 'gruenderin', { name: 'Backstube Neu', ort: 'Wels', slug: 'neu', sprache: 'de' }, new Date(), 'g@beispiel.test')
    if (!e.ok) throw new Error(e.grund)
    const db = env.authenticatedContext('gruenderin', { email_verified: true }).firestore()
    await assertSucceeds(getDoc(doc(db, `baeckereien/${e.baeckereiId}`)))
    await assertSucceeds(getDoc(doc(db, 'konten/gruenderin')))
    await assertSucceeds(updateDoc(doc(db, `baeckereien/${e.baeckereiId}`), { gruss: 'Frisch aus dem Ofen' }))
    await assertSucceeds(updateDoc(doc(db, `baeckereien/${e.baeckereiId}`), { einstellungen: { ...EINSTELLUNGEN, kapazitaet: 12 } }))
    await assertSucceeds(setDoc(doc(db, `baeckereien/${e.baeckereiId}/produkte/p1`), PRODUKT))
  })
})

describe('Rechte der Mitarbeit', () => {
  const helfer = () => env.authenticatedContext('helfer').firestore()
  const leser = () => env.authenticatedContext('leser').firestore()
  beforeEach(async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'bestellungen/o1'), { baeckereiId: 'b1', liefertag: '2026-11-28', status: 'neu' }))
  })

  it('alle Mitglieder lesen die Bäckerei und das Sortiment', async () => {
    await assertSucceeds(getDoc(doc(leser(), 'baeckereien/b1')))
    await assertSucceeds(getDocs(collection(leser(), 'baeckereien/b1/produkte')))
    await assertSucceeds(getDocs(collection(leser(), 'baeckereien/b1/team')))
  })
  it('mit Recht „bestellungen“: lesen und Status setzen; ohne: nichts', async () => {
    await assertSucceeds(getDoc(doc(helfer(), 'bestellungen/o1')))
    await assertSucceeds(updateDoc(doc(helfer(), 'bestellungen/o1'), { status: 'gepackt' }))
    await assertSucceeds(getDocs(query(collection(helfer(), 'bestellungen'), where('baeckereiId', '==', 'b1'), where('liefertag', '==', '2026-11-28'))))
    await assertFails(getDoc(doc(leser(), 'bestellungen/o1')))
    await assertFails(getDocs(query(collection(leser(), 'bestellungen'), where('baeckereiId', '==', 'b1'))))
    // Übersicht und Auswertung fragen einen Zeitraum ab (Index baeckereiId + liefertag).
    const zeitraum = (fs: ReturnType<typeof helfer>) =>
      query(collection(fs, 'bestellungen'), where('baeckereiId', '==', 'b1'), where('liefertag', '>=', '2026-11-01'), where('liefertag', '<=', '2026-11-30'), orderBy('liefertag'))
    await assertSucceeds(getDocs(zeitraum(helfer())))
    await assertFails(getDocs(zeitraum(leser())))
    await assertFails(updateDoc(doc(leser(), 'bestellungen/o1'), { status: 'geliefert' }))
  })
  it('mit Recht „bestellungen“: Touren ordnen, höchstens MAX_TOUREN; ohne: nicht', async () => {
    const touren = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `t${i}`, name: `Tour ${i}`, strassen: ['4020 Hauptstraße'] }))
    await assertSucceeds(updateDoc(doc(helfer(), 'baeckereien/b1'), { touren: touren(MAX_TOUREN) }))
    await assertFails(updateDoc(doc(helfer(), 'baeckereien/b1'), { touren: touren(MAX_TOUREN + 1) }))
    await assertFails(updateDoc(doc(helfer(), 'baeckereien/b1'), { touren: 'Nord' }))
    await assertFails(updateDoc(doc(leser(), 'baeckereien/b1'), { touren: touren(1) }))
  })
  it('mit Recht „bestellungen“: die Berechnung der Route an- und abschalten; ohne: nicht', async () => {
    await assertSucceeds(updateDoc(doc(helfer(), 'baeckereien/b1'), { routeBerechnen: false }))
    await assertFails(updateDoc(doc(helfer(), 'baeckereien/b1'), { routeBerechnen: 'ja' }))
    await assertFails(updateDoc(doc(leser(), 'baeckereien/b1'), { routeBerechnen: true }))
  })
  it('mit Recht „sortiment“: Produkte schreiben; ohne: nicht', async () => {
    await assertSucceeds(setDoc(doc(helfer(), 'baeckereien/b1/produkte/p1'), PRODUKT))
    await assertFails(setDoc(doc(leser(), 'baeckereien/b1/produkte/p2'), PRODUKT))
    await assertFails(deleteDoc(doc(leser(), 'baeckereien/b1/produkte/p1')))
  })
  it('ohne „stammdaten“ und „lieferung“: keine Stammdaten, keine Einstellungen', async () => {
    await assertFails(updateDoc(doc(helfer(), 'baeckereien/b1'), { gruss: 'Hallo' }))
    await assertFails(updateDoc(doc(helfer(), 'baeckereien/b1'), { benachrichtigung: { email: 'a@b.at', bestellungen: true } }))
    await assertFails(updateDoc(doc(helfer(), 'baeckereien/b1'), { einstellungen: { ...EINSTELLUNGEN, kapazitaet: 10 } }))
  })
  it('mit „stammdaten“ und „lieferung“ schon', async () => {
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'baeckereien/b1'), { rechte: { helfer: ['stammdaten', 'lieferung'] } }))
    await assertSucceeds(updateDoc(doc(helfer(), 'baeckereien/b1'), { gruss: 'Hallo' }))
    await assertSucceeds(updateDoc(doc(helfer(), 'baeckereien/b1'), { einstellungen: { ...EINSTELLUNGEN, kapazitaet: 10 } }))
  })
  it('mit „auftritt“ und „stammdaten“: Logo, Farbe, Kanäle und Impressum', async () => {
    // Ein Tippfehler im Namen eines Rechts sperrte sonst Berechtigte aus, ohne dass ein Verbotsfall es bemerkt.
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'baeckereien/b1'), { rechte: { helfer: ['auftritt', 'stammdaten'] } }))
    await assertSucceeds(updateDoc(doc(helfer(), 'baeckereien/b1'), { auftritt: { logo: 'logos/b1/neu.webp', farbe: '#2f6b4f' } }))
    await assertSucceeds(updateDoc(doc(helfer(), 'baeckereien/b1'), { kanaele: { instagram: 'https://www.instagram.com/kornblume', facebook: '', whatsapp: '', google: '' } }))
    const k = { firma: 'Kornblume e.U.', strasse: 'Gasse 1', plz: '4020', ort: 'Linz', telefon: '', email: 'hallo@kornblume.test', uid: '', firmenbuch: '', behoerde: '' }
    await assertSucceeds(updateDoc(doc(helfer(), 'baeckereien/b1'), { kontakt: k }))
  })
  it('die Benachrichtigung (Kundendaten per E-Mail) nur mit „stammdaten“ und „bestellungen“', async () => {
    const neu = { benachrichtigung: { email: 'a@b.at', bestellungen: true } }
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'baeckereien/b1'), { rechte: { helfer: ['stammdaten'] } }))
    await assertFails(updateDoc(doc(helfer(), 'baeckereien/b1'), neu))
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'baeckereien/b1'), { rechte: { helfer: ['stammdaten', 'bestellungen'] } }))
    await assertSucceeds(updateDoc(doc(helfer(), 'baeckereien/b1'), neu))
  })
  it('die eigenen Rechte vergibt sich niemand selbst', async () => {
    await assertFails(updateDoc(doc(helfer(), 'baeckereien/b1'), { rechte: { helfer: ['stammdaten'] } }))
    await assertFails(updateDoc(doc(helfer(), 'baeckereien/b1'), { mitglieder: { inhaber: 'inhaber', helfer: 'inhaber', leser: 'mitarbeit' } }))
    await assertFails(updateDoc(doc(env.authenticatedContext('inhaber').firestore(), 'baeckereien/b1'), { rechte: { leser: ['bestellungen'] } }))
  })
  it('Zustimmung zu den Rechtstexten und Löschmarke schreiben nur Functions', async () => {
    const inhaber = env.authenticatedContext('inhaber').firestore()
    await assertFails(updateDoc(doc(inhaber, 'baeckereien/b1'), { zustimmung: { version: '2099-01-01', am: new Date(), uid: 'inhaber' } }))
    await assertFails(updateDoc(doc(inhaber, 'baeckereien/b1'), { geloescht: true }))
  })
  it('Team-Liste schreibt nur die Function', async () => {
    await assertFails(setDoc(doc(env.authenticatedContext('inhaber').firestore(), 'baeckereien/b1/team/neu'), { rolle: 'inhaber' }))
  })
})

describe('konten', () => {
  it('jede:r liest nur den eigenen Eintrag und schreibt keinen', async () => {
    const inhaber = env.authenticatedContext('inhaber').firestore()
    await assertSucceeds(getDoc(doc(inhaber, 'konten/inhaber')))
    await assertFails(getDoc(doc(env.authenticatedContext('fremd').firestore(), 'konten/inhaber')))
    await assertFails(setDoc(doc(env.authenticatedContext('fremd').firestore(), 'konten/fremd'), { baeckereiId: 'b1' }))
    await assertFails(getDocs(collection(inhaber, 'konten')))
  })
})

describe('bestellungen', () => {
  const inhaber = () => env.authenticatedContext('inhaber').firestore()
  const fremd = () => env.authenticatedContext('fremd').firestore()
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'bestellungen/o1'), { baeckereiId: 'b1', liefertag: '2026-11-28', status: 'neu', gesamt: 9.3, kunde: { name: 'Anna', email: 'a@x.at' } })
      await setDoc(doc(ctx.firestore(), 'belegung/b1_2026-11-28'), { bestellungen: 1, stueck: { semmel: 4 } })
    })
  })

  it('Mitglieder lesen die Bestellungen ihrer Bäckerei, auch als Abfrage', async () => {
    await assertSucceeds(getDoc(doc(inhaber(), 'bestellungen/o1')))
    await assertSucceeds(getDocs(query(collection(inhaber(), 'bestellungen'), where('baeckereiId', '==', 'b1'), where('liefertag', '==', '2026-11-28'))))
  })
  it('sonst niemand', async () => {
    await assertFails(getDoc(doc(fremd(), 'bestellungen/o1')))
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'bestellungen/o1')))
    await assertFails(getDocs(collection(inhaber(), 'bestellungen')))
    await assertFails(getDocs(query(collection(fremd(), 'bestellungen'), where('baeckereiId', '==', 'b1'))))
  })
  it('Mitglieder setzen den Status bis „geliefert“, sonst nichts', async () => {
    await assertSucceeds(updateDoc(doc(inhaber(), 'bestellungen/o1'), { status: 'gepackt' }))
    await assertSucceeds(updateDoc(doc(inhaber(), 'bestellungen/o1'), { status: 'geliefert' }))
    await assertFails(updateDoc(doc(inhaber(), 'bestellungen/o1'), { status: 'storniert' }))
    await assertFails(updateDoc(doc(inhaber(), 'bestellungen/o1'), { gesamt: 0 }))
    await assertFails(updateDoc(doc(fremd(), 'bestellungen/o1'), { status: 'gepackt' }))
  })
  it('eine stornierte Bestellung bleibt storniert', async () => {
    // Sonst zählte sie wieder als Lieferung, ohne dass die Belegung sie mitzählt.
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'bestellungen/o1'), { status: 'storniert' }))
    for (const status of ['neu', 'gepackt', 'geliefert']) await assertFails(updateDoc(doc(inhaber(), 'bestellungen/o1'), { status }))
  })
  it('anlegen und löschen nur über die Function', async () => {
    await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'bestellungen/o2'), { baeckereiId: 'b1', status: 'neu' }))
    await assertFails(setDoc(doc(inhaber(), 'bestellungen/o2'), { baeckereiId: 'b1', status: 'neu' }))
    await assertFails(deleteDoc(doc(inhaber(), 'bestellungen/o1')))
  })
  it('Belegung ist einzeln öffentlich lesbar, aber nicht schreibbar', async () => {
    await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'belegung/b1_2026-11-28')))
    await assertFails(getDocs(collection(env.unauthenticatedContext().firestore(), 'belegung')))
    await assertFails(setDoc(doc(inhaber(), 'belegung/b1_2026-11-28'), { bestellungen: 0 }))
  })
  it('Firmen liest nur, wer das Recht „firmen“ hat; schreiben darf niemand aus dem Browser', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'firmen/f1'), { baeckereiId: 'b1', name: 'Hotel', preise: [], zugangHash: 'x' }))
    await assertSucceeds(getDoc(doc(inhaber(), 'firmen/f1')))
    await assertSucceeds(getDocs(query(collection(inhaber(), 'firmen'), where('baeckereiId', '==', 'b1'))))
    // „helfer“ darf Bestellungen und Sortiment, aber die Preise der Firmen sieht nur, wer eigens darf.
    const helfer = () => env.authenticatedContext('helfer').firestore()
    await assertFails(getDoc(doc(helfer(), 'firmen/f1')))
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'baeckereien/b1'), { 'rechte.helfer': ['firmen'] }))
    await assertSucceeds(getDoc(doc(helfer(), 'firmen/f1')))
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'firmen/f1')))
    await assertFails(getDocs(collection(inhaber(), 'firmen')))
    await assertFails(updateDoc(doc(inhaber(), 'firmen/f1'), { name: 'X' }))
    await assertFails(setDoc(doc(inhaber(), 'firmen/f2'), { baeckereiId: 'b1' }))
    await assertFails(deleteDoc(doc(inhaber(), 'firmen/f1')))
  })

  it('Abos lesen nur Mitglieder; schreiben nur Functions', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'abos/a1'), { baeckereiId: 'b1', status: 'aktiv' }))
    await assertSucceeds(getDoc(doc(inhaber(), 'abos/a1')))
    await assertSucceeds(getDocs(query(collection(inhaber(), 'abos'), where('baeckereiId', '==', 'b1'))))
    // So fragt services/abos.ts: nur laufende und pausierte.
    await assertSucceeds(getDocs(query(collection(inhaber(), 'abos'), where('baeckereiId', '==', 'b1'), where('status', 'in', ['aktiv', 'pausiert']))))
    await assertFails(getDocs(query(collection(fremd(), 'abos'), where('baeckereiId', '==', 'b1'), where('status', 'in', ['aktiv', 'pausiert']))))
    await assertFails(getDoc(doc(fremd(), 'abos/a1')))
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'abos/a1')))
    await assertFails(updateDoc(doc(inhaber(), 'abos/a1'), { status: 'gekuendigt' }))
    await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'abos/a2'), { baeckereiId: 'b1' }))
  })
  it('offene Einladungen sehen nur Inhaber:innen; schreiben nur Functions', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'einladungen/e1'), { baeckereiId: 'b1', email: 'x@y.at', benutzt: false }))
    await assertSucceeds(getDocs(query(collection(inhaber(), 'einladungen'), where('baeckereiId', '==', 'b1'))))
    await assertFails(getDoc(doc(env.authenticatedContext('helfer').firestore(), 'einladungen/e1')))
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'einladungen/e1')))
    await assertFails(setDoc(doc(inhaber(), 'einladungen/e2'), { baeckereiId: 'b1' }))
  })
  it('E-Mails sind zu', async () => {
    await assertFails(setDoc(doc(inhaber(), 'mail/m1'), { to: 'x@y.at' }))
    await assertFails(getDocs(collection(inhaber(), 'mail')))
  })
})

describe('alles andere', () => {
  it('ist zu', async () => {
    await assertFails(setDoc(doc(env.authenticatedContext('u1').firestore(), 'bestellungen/x'), { a: 1 }))
    await assertFails(getDoc(doc(env.authenticatedContext('u1').firestore(), 'irgendwas/x')))
    // Die Drossel (functions/src/drossel.ts) darf niemand lesen oder zurücksetzen.
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'drossel/x')))
    await assertFails(setDoc(doc(env.authenticatedContext('u1').firestore(), 'drossel/x'), { anzahl: 0 }))
  })
})

// Die wichtigste Grenze: Eine Bäckerei sieht und ändert nichts von einer anderen. „nachbar“ ist Inhaberin der
// Bäckerei b2 und hat dort alle Rechte – bei b1 darf sie trotzdem nichts, auch nicht über Umwege wie eine
// Abfrage über beide Bäckereien oder ein Logo aus dem fremden Ordner.
describe('Trennung der Bäckereien', () => {
  const nachbar = () => env.authenticatedContext('nachbar', { email_verified: true }).firestore()
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'baeckereien/b2'), {
        name: 'Bäckerei Nachbar', ort: 'Wels', slug: 'nachbar', sprache: 'de', gruss: '', unterschrift: 'Nachbar', ueberUns: '',
        inhaberUid: 'nachbar', mitglieder: { nachbar: 'inhaber' }, rechte: {}, einstellungen: EINSTELLUNGEN,
      })
      await setDoc(doc(db, 'baeckereien/b1/produkte/p1'), PRODUKT)
      await setDoc(doc(db, 'baeckereien/b1/team/inhaber'), { email: 'inhaber@kornblume.test', rolle: 'inhaber', rechte: [] })
      await setDoc(doc(db, 'bestellungen/o1'), { baeckereiId: 'b1', liefertag: '2026-11-28', status: 'neu', kunde: { name: 'Anna', email: 'a@x.at' } })
      await setDoc(doc(db, 'bestellungen/o2'), { baeckereiId: 'b2', liefertag: '2026-11-28', status: 'neu', kunde: { name: 'Bernd', email: 'b@x.at' } })
      await setDoc(doc(db, 'abos/a1'), { baeckereiId: 'b1', status: 'aktiv' })
      await setDoc(doc(db, 'firmen/f1'), { baeckereiId: 'b1', name: 'Hotel' })
      await setDoc(doc(db, 'einladungen/e1'), { baeckereiId: 'b1', email: 'x@y.at', benutzt: false })
    })
  })

  it('die eigene Bäckerei geht – Gegenprobe', async () => {
    await assertSucceeds(getDoc(doc(nachbar(), 'baeckereien/b2')))
    await assertSucceeds(getDoc(doc(nachbar(), 'bestellungen/o2')))
    await assertSucceeds(getDocs(query(collection(nachbar(), 'bestellungen'), where('baeckereiId', '==', 'b2'))))
  })
  it('liest nichts von der anderen Bäckerei', async () => {
    const db = nachbar()
    await assertFails(getDoc(doc(db, 'baeckereien/b1')))
    await assertFails(getDoc(doc(db, 'baeckereien/b1/produkte/p1')))
    await assertFails(getDocs(collection(db, 'baeckereien/b1/produkte')))
    await assertFails(getDocs(collection(db, 'baeckereien/b1/team')))
    await assertFails(getDoc(doc(db, 'bestellungen/o1')))
    await assertFails(getDocs(query(collection(db, 'bestellungen'), where('baeckereiId', '==', 'b1'))))
    await assertFails(getDocs(query(collection(db, 'bestellungen'), where('baeckereiId', 'in', ['b1', 'b2']))))
    await assertFails(getDocs(query(collection(db, 'bestellungen'), where('baeckereiId', '==', 'b1'), where('zahlung', '==', 'rechnung'), where('liefertag', '>=', '2026-11-01'))))
    await assertFails(getDocs(query(collection(db, 'bestellungen'), where('liefertag', '==', '2026-11-28'))))
    await assertFails(getDoc(doc(db, 'abos/a1')))
    await assertFails(getDoc(doc(db, 'firmen/f1')))
    await assertFails(getDocs(query(collection(db, 'firmen'), where('baeckereiId', '==', 'b1'))))
    await assertFails(getDocs(query(collection(db, 'abos'), where('baeckereiId', '==', 'b1'))))
    await assertFails(getDoc(doc(db, 'einladungen/e1')))
    await assertFails(getDocs(query(collection(db, 'einladungen'), where('baeckereiId', '==', 'b1'))))
    await assertFails(getDoc(doc(db, 'konten/inhaber')))
  })
  it('ändert nichts an der anderen Bäckerei', async () => {
    const db = nachbar()
    await assertFails(updateDoc(doc(db, 'baeckereien/b1'), { gruss: 'Übernommen' }))
    await assertFails(updateDoc(doc(db, 'baeckereien/b1'), { mitglieder: { inhaber: 'inhaber', nachbar: 'inhaber' } }))
    await assertFails(updateDoc(doc(db, 'baeckereien/b1'), { einstellungen: { ...EINSTELLUNGEN, kapazitaet: 1 } }))
    await assertFails(updateDoc(doc(db, 'baeckereien/b1'), { touren: [] }))
    await assertFails(updateDoc(doc(db, 'baeckereien/b1'), { routeBerechnen: false }))
    await assertFails(setDoc(doc(db, 'baeckereien/b1/produkte/p9'), PRODUKT))
    await assertFails(setDoc(doc(db, 'baeckereien/b1/produkte/p1'), { ...PRODUKT, preis: 99 }))
    await assertFails(deleteDoc(doc(db, 'baeckereien/b1/produkte/p1')))
    await assertFails(setDoc(doc(db, 'baeckereien/b1/team/nachbar'), { rolle: 'inhaber' }))
    await assertFails(updateDoc(doc(db, 'bestellungen/o1'), { status: 'geliefert' }))
    await assertFails(updateDoc(doc(db, 'abos/a1'), { status: 'gekuendigt' }))
    await assertFails(updateDoc(doc(db, 'firmen/f1'), { baeckereiId: 'b2' }))
    await assertFails(deleteDoc(doc(db, 'einladungen/e1')))
  })
  it('holt nichts herüber: keine fremde Bestellung, kein Mitglied, kein fremdes Logo', async () => {
    const db = nachbar()
    // Eine Bestellung der anderen Bäckerei auf die eigene umschreiben – auch als Inhaberin der eigenen nicht.
    await assertFails(updateDoc(doc(db, 'bestellungen/o1'), { baeckereiId: 'b2' }))
    await assertFails(updateDoc(doc(db, 'bestellungen/o2'), { baeckereiId: 'b1' }))
    // In der eigenen Bäckerei niemanden von der anderen eintragen und kein Bild aus deren Ordner zeigen.
    await assertFails(updateDoc(doc(db, 'baeckereien/b2'), { mitglieder: { nachbar: 'inhaber', inhaber: 'mitarbeit' } }))
    await assertFails(updateDoc(doc(db, 'baeckereien/b2'), { auftritt: { logo: 'logos/b1/abc.webp', farbe: null } }))
    await assertFails(updateDoc(doc(db, 'baeckereien/b2'), { auftritt: { logo: null, farbe: null, symbol: 'logos/b1/abc.png' } }))
    await assertSucceeds(updateDoc(doc(db, 'baeckereien/b2'), { auftritt: { logo: 'logos/b2/abc.webp', farbe: null } }))
  })
})
