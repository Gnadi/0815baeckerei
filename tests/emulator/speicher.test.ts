import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, setDoc } from 'firebase/firestore'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'

// storage.rules gegen den Storage-Emulator (npm run test:emulator). Die Regeln lesen das
// Bäckerei-Dokument aus Firestore, deshalb laufen beide Emulatoren.
let env: RulesTestEnvironment

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-semmelpost',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
    storage: { rules: readFileSync('storage.rules', 'utf8') },
  })
})
afterAll(async () => { await env?.cleanup() })

beforeEach(async () => {
  await env.clearFirestore()
  await env.clearStorage()
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'baeckereien/b1'), {
      name: 'Kornblume', mitglieder: { inhaber: 'inhaber', grafik: 'mitarbeit', helfer: 'mitarbeit' }, rechte: { grafik: ['auftritt'], helfer: ['bestellungen'] },
    })
    // Inhaberin einer anderen Bäckerei: bei sich darf sie alles, bei b1 nichts.
    await setDoc(doc(ctx.firestore(), 'baeckereien/b2'), { name: 'Nachbar', mitglieder: { nachbar: 'inhaber' }, rechte: {} })
  })
})

const bild = new Uint8Array([82, 73, 70, 70, 0, 0, 0, 0])
/** Ein Upload als echtes Promise (das UploadTask der Compat-API ist nur „thenable“). */
const hoch = (uid: string | null, pfad: string, typ = 'image/webp', daten: Uint8Array = bild) => {
  const ctx = uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()
  const aufgabe = ctx.storage().ref(pfad).put(daten, { contentType: typ })
  return new Promise((fertig, fehler) => { aufgabe.then(fertig, fehler) })
}

// Der Storage-Emulator fragt Firestore (für firestore.get in storage.rules) über den
// HTTP-Client des Firebase-CLI ab, und der nimmt HTTPS_PROXY ohne NO_PROXY. Hinter einem
// Proxy (z. B. in einer Cloud-Sandbox, siehe AGENTS.md) kommt dort nichts an, und jedes
// „erlaubt“ wird zu „verboten“. Diese Fälle laufen deshalb nur ohne Proxy; die Fälle,
// die abgelehnt werden müssen, laufen immer.
const ohneProxy = !process.env.HTTPS_PROXY && !process.env.https_proxy
// In der CI gibt es keinen Proxy. Hätte ein Runner doch einen, würden die Positivfälle still übersprungen –
// dann lieber laut scheitern.
if (process.env.CI && !ohneProxy) throw new Error('In der CI darf kein HTTPS_PROXY gesetzt sein: sonst prüft speicher.test.ts die erlaubten Fälle nicht.')

describe('Logos in Storage', () => {
  it.runIf(ohneProxy)('Inhaber:innen und wer „auftritt“ darf, laden hoch', async () => {
    await assertSucceeds(hoch('inhaber', 'logos/b1/logo-a.webp'))
    await assertSucceeds(hoch('grafik', 'logos/b1/logo-b-symbol.png', 'image/png'))
    // Derselbe Platz darf überschrieben werden.
    await assertSucceeds(hoch('inhaber', 'logos/b1/logo-a.webp'))
    // Grenzfälle, die gehen müssen: JPEG und ein Byte unter 1 MiB.
    await assertSucceeds(hoch('grafik', 'logos/b1/logo-a.jpg', 'image/jpeg', new Uint8Array(1024 * 1024 - 1)))
  })
  it('andere nicht – auch nicht in fremde Ordner', async () => {
    await assertFails(hoch('helfer', 'logos/b1/logo-a.webp'))
    await assertFails(hoch('fremd', 'logos/b1/logo-a.webp'))
    await assertFails(hoch(null, 'logos/b1/logo-a.webp'))
    await assertFails(hoch('inhaber', 'logos/b2/logo-a.webp'))
  })
  it('nur Bilder, kein SVG, nicht zu groß, nur die festen Plätze', async () => {
    await assertFails(hoch('inhaber', 'logos/b1/logo-a.svg', 'image/svg+xml'))
    await assertFails(hoch('inhaber', 'logos/b1/logo-a.webp', 'text/html'))
    await assertFails(hoch('inhaber', 'logos/b1/../x.webp'))
    await assertFails(hoch('inhaber', 'logos/b1/logo-a.webp', 'image/webp', new Uint8Array(1024 * 1024 + 1)))
    // Beliebige Namen gehen nicht – sonst ließen sich beliebig viele öffentliche Dateien ablegen.
    await assertFails(hoch('inhaber', 'logos/b1/abc.webp'))
    await assertFails(hoch('inhaber', 'logos/b1/logo-c.webp'))
  })
  it('lesen darf jede:r, sonst ist Storage zu', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await ctx.storage().ref('logos/b1/abc.webp').put(bild, { contentType: 'image/webp' }) })
    await assertSucceeds(env.unauthenticatedContext().storage().ref('logos/b1/abc.webp').getMetadata())
    await assertFails(hoch('inhaber', 'anderes/abc.webp'))
  })
  it.runIf(ohneProxy)('löschen nur mit Recht', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await ctx.storage().ref('logos/b1/abc.webp').put(bild, { contentType: 'image/webp' }) })
    await assertFails(env.authenticatedContext('helfer').storage().ref('logos/b1/abc.webp').delete())
    await assertSucceeds(env.authenticatedContext('inhaber').storage().ref('logos/b1/abc.webp').delete())
    // Mitarbeit mit „auftritt“ darf es auch.
    await env.withSecurityRulesDisabled(async (ctx) => { await ctx.storage().ref('logos/b1/abc.webp').put(bild, { contentType: 'image/webp' }) })
    await assertSucceeds(env.authenticatedContext('grafik').storage().ref('logos/b1/abc.webp').delete())
  })
})

describe('Fotos für Beiträge in Storage', () => {
  // Alles mit den Fotos läuft über Functions (functions/src/fotos.ts, getestet in fotos.test.ts); der Browser
  // bekommt hier nichts, auch das eigene Team nicht.
  const jpeg = (uid: string | null, pfad: string) => hoch(uid, pfad, 'image/jpeg')
  const ablegen = (pfad: string) => env.withSecurityRulesDisabled(async (ctx) => { await ctx.storage().ref(pfad).put(bild, { contentType: 'image/jpeg' }) })

  it('für den Browser ganz zu – auch fürs Team: nicht lesen, nicht hochladen, nicht löschen', async () => {
    await ablegen('fotos/b1/0.jpg')
    for (const uid of ['inhaber', 'helfer', 'fremd']) {
      const s = env.authenticatedContext(uid).storage()
      await assertFails(s.ref('fotos/b1/0.jpg').getMetadata())
      await assertFails(s.ref('fotos/b1').listAll())
      await assertFails(s.ref('fotos/b1/0.jpg').delete())
      await assertFails(jpeg(uid, 'fotos/b1/1.jpg'))
    }
    await assertFails(env.unauthenticatedContext().storage().ref('fotos/b1/0.jpg').getMetadata())
    await assertFails(jpeg(null, 'fotos/b1/1.jpg'))
  })
})

describe('Trennung der Bäckereien in Storage', () => {
  const ablegen = (pfad: string) => env.withSecurityRulesDisabled(async (ctx) => { await ctx.storage().ref(pfad).put(bild, { contentType: 'image/jpeg' }) })
  const nachbar = () => env.authenticatedContext('nachbar').storage()

  it.runIf(ohneProxy)('Gegenprobe: im eigenen Ordner geht es', async () => {
    await assertSucceeds(hoch('nachbar', 'logos/b2/logo-a.webp'))
  })
  it('die Inhaberin einer anderen Bäckerei lädt nichts in fremde Ordner und löscht nichts', async () => {
    await ablegen('fotos/b1/0.jpg')
    await ablegen('logos/b1/abc.webp')
    await assertFails(hoch('nachbar', 'logos/b1/logo-b.webp'))
    await assertFails(hoch('nachbar', 'fotos/b1/1.jpg', 'image/jpeg'))
    await assertFails(nachbar().ref('logos/b1/abc.webp').delete())
    await assertFails(nachbar().ref('fotos/b1/0.jpg').delete())
  })
  it('und sieht die Fotos der anderen nicht', async () => {
    await ablegen('fotos/b1/0.jpg')
    await assertFails(nachbar().ref('fotos/b1/0.jpg').getMetadata())
    await assertFails(nachbar().ref('fotos/b1/0.jpg').getDownloadURL())
    await assertFails(nachbar().ref('fotos/b1').listAll())
    await assertFails(nachbar().ref('fotos').listAll())
  })
})
