// Legt die Demo-Bäckerei im Firestore-Emulator an: erreichbar unter
// http://kornblume.localhost:5173 oder http://localhost:5173/b/kornblume.
// Schreibt über die REST-Schnittstelle des Emulators mit „Bearer owner“, das umgeht die Regeln
// – nur der Emulator nimmt das an, ein echtes Projekt nie.
import { DEMO_BAECKEREI } from '../src/demo/demoDaten.ts'

const PROJEKT = process.env.GCLOUD_PROJECT || 'demo-semmelpost'
const HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080'

if (!PROJEKT.startsWith('demo-')) {
  throw new Error(`Seed nur gegen Demo-Projekte (demo-*), nicht gegen „${PROJEKT}“.`)
}

type Wert = Record<string, unknown>

function wert(v: unknown): Wert {
  if (v === null || v === undefined) return { nullValue: null }
  if (typeof v === 'boolean') return { booleanValue: v }
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }
  if (typeof v === 'string') return { stringValue: v }
  if (Array.isArray(v)) return { arrayValue: { values: v.map(wert) } }
  if (typeof v === 'object') return { mapValue: { fields: felder(v as Record<string, unknown>) } }
  throw new Error(`Nicht unterstützter Wert: ${String(v)}`)
}

const felder = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, wert(v)]))

async function schreibe(pfad: string, daten: Record<string, unknown>) {
  const url = `http://${HOST}/v1/projects/${PROJEKT}/databases/(default)/documents/${pfad}`
  const antwort = await fetch(url, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: felder(daten) }),
  })
  if (!antwort.ok) throw new Error(`${pfad}: ${antwort.status} ${await antwort.text()}`)
}

const ID = 'baeckerei-kornblume'
const SLUG = 'kornblume'
const { id: _id, slug: _slug, ...seite } = DEMO_BAECKEREI

await schreibe(`subdomains/${SLUG}`, { baeckereiId: ID })
await schreibe(`baeckereiSeiten/${ID}`, { ...seite, gruss: 'Willkommen im Emulator! Diese Bäckerei kommt aus scripts/seed-emulator.ts.' })
console.log(`Seed: ${SLUG} → ${ID} (${PROJEKT} auf ${HOST})`)
