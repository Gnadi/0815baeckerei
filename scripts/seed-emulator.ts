// Legt die Demo-Bäckerei in den Emulatoren an: erreichbar unter http://kornblume.localhost:5173
// (oder http://localhost:5173/b/kornblume), Verwaltung unter /verwaltung mit dem Konto unten.
// Schreibt über die REST-Schnittstellen der Emulatoren mit „Bearer owner“; das umgeht die
// Regeln – nur ein Emulator nimmt das an, ein echtes Projekt nie.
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
  mitglieder: { [uid]: 'inhaber', [helfer]: 'mitarbeit' }, rechte: { [helfer]: ['bestellungen'] }, einladungsEpoche: 0,
  benachrichtigung: { email: DEMO_KONTO.email, bestellungen: true }, erstelltAm: new Date(),
})
for (const [i, { id, ...p }] of produkte.entries()) await schreibe(`baeckereien/${ID}/produkte/${id}`, { ...p, reihenfolge: i + 1, aktiv: true })
await schreibe(`subdomains/${SLUG}`, { baeckereiId: ID, vergebenAm: new Date() })
await schreibe(`konten/${uid}`, { baeckereien: { [ID]: { slug: SLUG, rolle: 'inhaber' } } })
await schreibe(`konten/${helfer}`, { baeckereien: { [ID]: { slug: SLUG, rolle: 'mitarbeit' } } })
await schreibe(`baeckereien/${ID}/team/${uid}`, { email: DEMO_KONTO.email, rolle: 'inhaber', rechte: [], seit: new Date() })
await schreibe(`baeckereien/${ID}/team/${helfer}`, { email: DEMO_MITARBEIT.email, rolle: 'mitarbeit', rechte: ['bestellungen'], seit: new Date() })
// Die Function seiteSpiegeln schreibt das auch – aber nur, wenn die Functions im Emulator laufen.
await schreibe(`baeckereiSeiten/${ID}`, { ...seite, gruss, slug: SLUG, produkte })

console.log(`Seed: ${SLUG} → ${ID} (${PROJEKT})`)
console.log(`      Verwaltung: ${DEMO_KONTO.email} / ${DEMO_KONTO.passwort} (Inhaberin)`)
console.log(`                  ${DEMO_MITARBEIT.email} / ${DEMO_MITARBEIT.passwort} (Mitarbeit, nur Bestellungen)`)
