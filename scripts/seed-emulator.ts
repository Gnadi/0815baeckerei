// Legt die Demo-Bäckerei in den Emulatoren an: erreichbar unter http://kornblume.localhost:5173
// (oder http://localhost:5173/b/kornblume), Verwaltung unter /verwaltung mit dem Konto unten.
// Schreibt über die REST-Schnittstellen der Emulatoren mit „Bearer owner“; das umgeht die
// Regeln – nur ein Emulator nimmt das an, ein echtes Projekt nie.
import { createHash } from 'node:crypto'
import { DEMO_BAECKEREI } from '../src/demo/demoDaten.ts'

const PROJEKT = process.env.GCLOUD_PROJECT || 'demo-semmelpost'
const FIRESTORE = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080'
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099'

if (!PROJEKT.startsWith('demo-')) {
  throw new Error(`Seed nur gegen Demo-Projekte (demo-*), nicht gegen „${PROJEKT}“.`)
}

export const DEMO_KONTO = { email: 'backstube@kornblume.test', passwort: 'kornblume123' }
/** Ein Teammitglied, das nur Bestellungen bearbeiten darf. */
export const DEMO_MITARBEIT = { email: 'mitarbeit@kornblume.test', passwort: 'kornblume123' }

/** Der Link einer erfundenen Firma; im Emulator darf der Schlüssel bekannt sein. */
const DEMO_FIRMA = { id: 'demo-hotel', schluessel: 'hotel-demo-schluessel' }

type Wert = Record<string, unknown>

function wert(v: unknown): Wert {
  if (v === null || v === undefined) return { nullValue: null }
  if (v instanceof Date) return { timestampValue: v.toISOString() }
  if (typeof v === 'boolean') return { booleanValue: v }
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }
  if (typeof v === 'string') return { stringValue: v }
  if (Array.isArray(v)) return { arrayValue: { values: v.map(wert) } }
  if (typeof v === 'object') return { mapValue: { fields: felder(v as Record<string, unknown>) } }
  throw new Error(`Nicht unterstützter Wert: ${String(v)}`)
}

const felder = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, wert(v)]))

async function anfrage(url: string, body: unknown) {
  const antwort = await fetch(url, {
    method: url.includes('/documents/') ? 'PATCH' : 'POST',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const daten = await antwort.json().catch(() => ({}))
  return { ok: antwort.ok, daten: daten as Record<string, unknown> }
}

async function schreibe(pfad: string, daten: Record<string, unknown>) {
  const r = await anfrage(`http://${FIRESTORE}/v1/projects/${PROJEKT}/databases/(default)/documents/${pfad}`, { fields: felder(daten) })
  if (!r.ok) throw new Error(`${pfad}: ${JSON.stringify(r.daten)}`)
}

/** Konto im Auth-Emulator, mit bestätigter E-Mail. Gibt es das Konto schon, wird es wiederverwendet. */
async function konto(k: { email: string; passwort: string }): Promise<string> {
  const basis = `http://${AUTH}/identitytoolkit.googleapis.com/v1`
  let r = await anfrage(`${basis}/accounts:signUp?key=demo`, { email: k.email, password: k.passwort })
  if (!r.ok) r = await anfrage(`${basis}/accounts:signInWithPassword?key=demo`, { email: k.email, password: k.passwort })
  const uid = r.daten.localId
  if (typeof uid !== 'string') throw new Error(`Auth-Emulator: ${JSON.stringify(r.daten)}`)
  const b = await anfrage(`${basis}/projects/${PROJEKT}/accounts:update`, { localId: uid, emailVerified: true })
  if (!b.ok) throw new Error(`Auth-Emulator: ${JSON.stringify(b.daten)}`)
  return uid
}

const ID = 'baeckerei-kornblume'
const SLUG = 'kornblume'
const { id: _id, slug: _slug, produkte, ...seite } = DEMO_BAECKEREI
const uid = await konto(DEMO_KONTO)
const helfer = await konto(DEMO_MITARBEIT)
const gruss = 'Willkommen im Emulator! Diese Bäckerei kommt aus scripts/seed-emulator.ts.'

await schreibe(`baeckereien/${ID}`, {
  ...seite, gruss, slug: SLUG, inhaberUid: uid,
  // Der Start der Tour. Die Hausnummer gibt es nicht; gerechnet wird ab dem nächsten Haus.
  kontakt: { ...seite.kontakt, strasse: 'Goethestraße 199' },
  // Die Farbe steht in der Bäckerei unter `auftritt`; der Spiegel liest sie nur dort.
  auftritt: { logo: null, symbol: null, farbe: seite.farbe },
  mitglieder: { [uid]: 'inhaber', [helfer]: 'mitarbeit' }, rechte: { [helfer]: ['bestellungen'] }, einladungsEpoche: 0,
  // Zwei Touren; die Garnisonstraße und 4030 fehlen absichtlich, damit die Verwaltung auch eine noch nicht zugeteilte Straße zeigt.
  touren: [
    { id: 'mitte', name: 'Mitte', strassen: ['4020 Goethestraße', '4020 Bürgerstraße', '4020 Herrenstraße', '4020 Dametzstraße'] },
    { id: 'urfahr', name: 'Urfahr', strassen: ['4040 Hauptstraße', '4040 Ferihumerstraße', '4040 Blütenstraße', '4040 Gerstmayrweg', '4040 Erfundene Gasse'] },
  ],
  benachrichtigung: { email: DEMO_KONTO.email, bestellungen: true }, erstelltAm: new Date(),
})
for (const [i, { id, ...p }] of produkte.entries()) await schreibe(`baeckereien/${ID}/produkte/${id}`, { ...p, reihenfolge: i + 1, aktiv: true, nurFirmen: false })
// Nur für Firmen: steht im Sortiment und in der Preisliste des Hotels, aber nie in `baeckereiSeiten/`.
const NUR_FIRMEN = { id: 'semmelblech', name: 'Semmelblech (60 Stück)', notiz: 'fürs Frühstücksbuffet', preis: 24, form: 'semmel', kontingent: 50, allergene: ['A'] }
{
  const { id, ...p } = NUR_FIRMEN
  await schreibe(`baeckereien/${ID}/produkte/${id}`, { ...p, reihenfolge: produkte.length + 1, aktiv: true, nurFirmen: true })
}
await schreibe(`subdomains/${SLUG}`, { baeckereiId: ID, vergebenAm: new Date() })
await schreibe(`konten/${uid}`, { baeckereien: { [ID]: { slug: SLUG, rolle: 'inhaber' } } })
await schreibe(`konten/${helfer}`, { baeckereien: { [ID]: { slug: SLUG, rolle: 'mitarbeit' } } })
await schreibe(`baeckereien/${ID}/team/${uid}`, { email: DEMO_KONTO.email, rolle: 'inhaber', rechte: [], seit: new Date() })
await schreibe(`baeckereien/${ID}/team/${helfer}`, { email: DEMO_MITARBEIT.email, rolle: 'mitarbeit', rechte: ['bestellungen'], seit: new Date() })
// Die Function seiteSpiegeln schreibt das auch – aber nur, wenn die Functions im Emulator laufen.
await schreibe(`baeckereiSeiten/${ID}`, { ...seite, gruss, slug: SLUG, produkte })

// Erfundene Bestellungen der letzten 26 Wochen und ein paar Abos, damit Übersicht und Auswertung
// lokal etwas zeigen. Zufällig, aber jedes Mal gleich (fester Startwert); alle E-Mails enden auf .test.
let zufallsStand = 20261128
const zufall = () => { zufallsStand = (zufallsStand * 1103515245 + 12345) % 2 ** 31; return zufallsStand / 2 ** 31 }
const wahl = <T,>(l: T[]) => l[Math.floor(zufall() * l.length)]
const zwei = (n: number) => String(n).padStart(2, '0')
const tagText = (d: Date) => `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`
const e = seite.einstellungen
// Straßen, die es gibt, damit die Tour etwas zu berechnen hat (public/adressen/). Die Haushalte darin sind erfunden,
// ebenso die „Erfundene Gasse“: Sie zeigt, was mit einer Adresse passiert, die das Register nicht kennt.
const STRASSEN: Record<string, string[]> = {
  4020: ['Goethestraße', 'Bürgerstraße', 'Herrenstraße', 'Dametzstraße', 'Garnisonstraße'],
  4040: ['Hauptstraße', 'Ferihumerstraße', 'Blütenstraße', 'Gerstmayrweg', 'Erfundene Gasse'],
  4030: ['Dauphinestraße', 'Denkstraße', 'Gutenbergstraße', 'Holzingerstraße', 'Lenkstraße'],
}
const haushalte = Array.from({ length: 48 }, (_, i) => ({
  name: `${wahl(['Anna', 'Bernd', 'Clara', 'David', 'Eva', 'Franz', 'Gabi', 'Hans', 'Iris', 'Jakob'])} ${wahl(['Huber', 'Gruber', 'Bauer', 'Wagner', 'Pichler', 'Moser'])}`,
  email: i % 7 === 6 ? '' : `kunde${i}@beispiel.test`,
  plz: wahl(['4020', '4020', '4020', '4040', '4040', '4030']),
  strasseNr: Math.floor(zufall() * 5),
  hausnummer: String(1 + Math.floor(zufall() * 40)),
  treue: zufall(),
  telefon: i % 3 === 0 ? `+43 660 555 01${zwei(i)}` : '',
  stock: i % 4 === 1 ? String(1 + (i % 5)) : '',
  hinweis: ['', 'Sackerl an die Türschnalle hängen', '', 'Hintereingang, der Hund bellt nur', ''][i % 5],
}))
const abos = haushalte.slice(0, 9).map((h, i) => ({ id: `demo-abo-${i}`, h, wochentag: wahl(e.liefertage), korb: { semmel: 2 + Math.floor(zufall() * 6), ...(zufall() < 0.5 ? { bauernbrot: 1 } : {}) } }))
const preis = new Map(produkte.map((p) => [p.id, p]))
const schreibvorgaenge: unknown[] = []
const doku = (pfad: string, daten: Record<string, unknown>) =>
  schreibvorgaenge.push({ update: { name: `projects/${PROJEKT}/databases/(default)/documents/${pfad}`, fields: felder(daten) } })
const heute = new Date()
let nr = 0
for (let i = -182; i <= 3; i++) {
  const d = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() + i)
  if (!e.liefertage.includes(d.getDay() as never)) continue
  // Mehr am Wochenende, langsam wachsend, und um Weihnachten herum ein Knick.
  const basis = (d.getDay() === 0 || d.getDay() === 6 ? 26 : 12) * (0.7 + 0.3 * ((i + 182) / 185))
  const bestellungen: { h: typeof haushalte[number]; korb: Record<string, number>; aboId: string | null }[] = []
  for (const a of abos) if (a.wochentag === d.getDay() && i < 1) bestellungen.push({ h: a.h, korb: a.korb, aboId: a.id })
  const anzahl = Math.round(basis * (0.8 + zufall() * 0.4)) - bestellungen.length
  for (let j = 0; j < anzahl; j++) {
    const h = zufall() < 0.6 ? haushalte.filter((x) => x.treue > 0.5)[Math.floor(zufall() * 20) % 24] ?? wahl(haushalte) : wahl(haushalte)
    const korb: Record<string, number> = {}
    for (let k = 0; k < 1 + Math.floor(zufall() * 3); k++) {
      const p = zufall() < 0.45 ? 'semmel' : wahl(produkte).id
      korb[p] = (korb[p] ?? 0) + (p === 'semmel' ? 2 + Math.floor(zufall() * 5) : 1 + Math.floor(zufall() * 2))
    }
    bestellungen.push({ h, korb, aboId: null })
  }
  for (const { h, korb, aboId } of bestellungen) {
    const positionen = Object.entries(korb).map(([id, menge]) => ({ id, name: preis.get(id)!.name, preis: preis.get(id)!.preis, menge }))
    const zwischensumme = Math.round(positionen.reduce((s, p) => s + p.preis * p.menge, 0) * 100) / 100
    const lieferung = e.gratisAb !== null && zwischensumme >= e.gratisAb ? 0 : e.liefergebuehr
    const storniert = i < 0 && zufall() < 0.04
    nr++
    doku(`bestellungen/demo-${nr}`, {
      baeckereiId: ID, baeckereiName: seite.name, slug: SLUG, liefertag: tagText(d), bestellschluss: `${tagText(new Date(d.getTime() - 86_400_000))}T18:00`,
      nummer: `D${zwei(nr % 100)}-${nr}`, status: storniert ? 'storniert' : i < 0 ? 'geliefert' : 'neu', positionen,
      zwischensumme, lieferung, gesamt: Math.round((zwischensumme + lieferung) * 100) / 100,
      kunde: { name: h.name, email: h.email, telefon: h.telefon }, adresse: { strasse: STRASSEN[h.plz][h.strasseNr], hausnummer: h.hausnummer, stock: h.stock, plz: h.plz },
      hinweis: h.hinweis, zeit: wahl(e.zeitfenster.slice(0, 4).concat(e.zeitfenster)), zahlung: e.kartenzahlung && zufall() < 0.3 ? 'karte' : 'bar',
      abo: !!aboId, aboId, ausAbo: !!aboId, erinnern: false, erinnert: true, ausserhalbGebiet: h.plz === '4030',
      eingetragenVon: h.email ? null : uid, storniertVon: storniert ? wahl(['kunde', 'kunde', 'baeckerei']) : null,
      sprache: 'de', zugangHash: '', erstelltAm: new Date(d.getTime() - 86_400_000 * 2),
    })
  }
}
for (const a of abos) {
  doku(`abos/${a.id}`, {
    baeckereiId: ID, slug: SLUG, baeckereiName: seite.name, wochentag: a.wochentag, korb: a.korb,
    positionen: Object.entries(a.korb).map(([id, menge]) => ({ id, name: preis.get(id)!.name, menge })),
    kunde: { name: a.h.name, email: a.h.email, telefon: '' }, adresse: { strasse: STRASSEN[a.h.plz][a.h.strasseNr], hausnummer: a.h.hausnummer, stock: '', plz: a.h.plz },
    hinweis: '', zeit: '7:00', zahlung: 'bar', erinnern: true, sprache: 'de', status: 'aktiv', pausiertBis: null,
    letzterTag: tagText(heute), zugangHashes: [], erstelltAm: new Date(),
  })
}
// Ein Hotel mit zwei Lieferorten, eigenen Preisen und ein paar gelieferten Bestellungen auf Rechnung.
const firmenOrte = [
  { id: 'kueche', name: 'Frühstücksküche', strasse: 'Hauptplatz', hausnummer: '12', stock: '', plz: '4020', zeit: '5:30', hinweis: 'Lieferanteneingang hinten' },
  { id: 'seehaus', name: 'Seehaus', strasse: 'Uferweg', hausnummer: '3', stock: '', plz: '4040', zeit: '6:00', hinweis: '' },
]
const firmenPreise = produkte.slice(0, 5).map((p, i) => ({ produktId: p.id, preis: Math.round(p.preis * 80) / 100, hoechstens: i === 0 ? 300 : null }))
  .concat({ produktId: NUR_FIRMEN.id, preis: 21.5, hoechstens: 5 })
doku(`firmen/${DEMO_FIRMA.id}`, {
  baeckereiId: ID, name: 'Hotel Probe', uid: '', ansprechperson: 'Kim Probe', email: 'kueche@hotel.test', telefon: '0732 000000',
  rechnungsadresse: 'Hotel Probe\nHauptplatz 12\n4020 Linz', orte: firmenOrte, preise: firmenPreise, liefertage: [1, 2, 3, 4, 5, 6, 0],
  bestellschluss: { tageVorher: 1, uhrzeit: '12:00' }, sprache: 'de', aktiv: true,
  zugangHash: createHash('sha256').update(DEMO_FIRMA.schluessel).digest('hex'), linkAm: new Date(), erstelltAm: new Date(), erstelltVon: uid,
})
for (let i = -35; i < 0; i += 2) {
  const d = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() + i)
  const ort = firmenOrte[i % 3 === 0 ? 1 : 0]
  const positionen = firmenPreise.slice(0, 2).map((p, j) => ({ id: p.produktId, name: preis.get(p.produktId)!.name, preis: p.preis, menge: j === 0 ? 120 : 30 }))
  const gesamt = Math.round(positionen.reduce((s, p) => s + p.preis * p.menge, 0) * 100) / 100
  doku(`bestellungen/demo-firma${i}`, {
    baeckereiId: ID, baeckereiName: seite.name, slug: SLUG, firmaId: DEMO_FIRMA.id, firmaName: 'Hotel Probe', firmaOrt: ort.id, firmaOrtName: ort.name,
    liefertag: tagText(d), bestellschluss: `${tagText(new Date(d.getTime() - 86_400_000))}T12:00`, nummer: `F-${-i}`, status: 'geliefert', positionen,
    zwischensumme: gesamt, lieferung: 0, gesamt, kunde: { name: `Hotel Probe – ${ort.name}`, email: 'kueche@hotel.test', telefon: '' },
    adresse: { strasse: ort.strasse, hausnummer: ort.hausnummer, stock: '', plz: ort.plz }, lieferhinweis: ort.hinweis, hinweis: '', zeit: ort.zeit,
    zahlung: 'rechnung', abo: false, aboId: null, ausAbo: false, erinnern: false, erinnert: true, ausserhalbGebiet: false, eingetragenVon: null,
    storniertVon: null, sprache: 'de', zugangHash: null, erstelltAm: new Date(d.getTime() - 86_400_000 * 2),
  })
}
for (let i = 0; i < schreibvorgaenge.length; i += 400) {
  const r = await anfrage(`http://${FIRESTORE}/v1/projects/${PROJEKT}/databases/(default)/documents:commit`, { writes: schreibvorgaenge.slice(i, i + 400) })
  if (!r.ok) throw new Error(`Demo-Bestellungen: ${JSON.stringify(r.daten)}`)
}

console.log(`Seed: ${SLUG} → ${ID} (${PROJEKT}), ${nr} erfundene Bestellungen`)
console.log(`      Verwaltung: ${DEMO_KONTO.email} / ${DEMO_KONTO.passwort} (Inhaberin)`)
console.log(`                  ${DEMO_MITARBEIT.email} / ${DEMO_MITARBEIT.passwort} (Mitarbeit, nur Bestellungen)`)
console.log(`      Firma:      http://${SLUG}.localhost:5173/b2b/${DEMO_FIRMA.id}?k=${DEMO_FIRMA.schluessel}`)
