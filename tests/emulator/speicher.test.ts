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

describe('Logos in Storage', () => {
  it.runIf(ohneProxy)('Inhaber:innen und wer „auftritt“ darf, laden hoch', async () => {
    await assertSucceeds(hoch('inhaber', 'logos/b1/abc.webp'))
    await assertSucceeds(hoch('grafik', 'logos/b1/def.png', 'image/png'))
  })
  it('andere nicht – auch nicht in fremde Ordner', async () => {
    await assertFails(hoch('helfer', 'logos/b1/abc.webp'))
    await assertFails(hoch('fremd', 'logos/b1/abc.webp'))
    await assertFails(hoch(null, 'logos/b1/abc.webp'))
    await assertFails(hoch('inhaber', 'logos/b2/abc.webp'))
  })
  it('nur Bilder, kein SVG, nicht zu groß, saubere Dateinamen', async () => {
    await assertFails(hoch('inhaber', 'logos/b1/abc.svg', 'image/svg+xml'))
    await assertFails(hoch('inhaber', 'logos/b1/abc.webp', 'text/html'))
    await assertFails(hoch('inhaber', 'logos/b1/../x.webp'))
    await assertFails(hoch('inhaber', 'logos/b1/abc.webp', 'image/webp', new Uint8Array(1024 * 1024 + 1)))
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
  })
})

describe('Fotos für Beiträge in Storage', () => {
  const jpeg = (uid: string | null, pfad: string, daten: Uint8Array = bild) => hoch(uid, pfad, 'image/jpeg', daten)
  const ablegen = (pfad: string) => env.withSecurityRulesDisabled(async (ctx) => { await ctx.storage().ref(pfad).put(bild, { contentType: 'image/jpeg' }) })

  it.runIf(ohneProxy)('das ganze Team legt ab und löscht – auch ohne Recht „auftritt“', async () => {
    await assertSucceeds(jpeg('helfer', 'fotos/b1/0.jpg'))
    await assertSucceeds(jpeg('inhaber', 'fotos/b1/23.jpg'))
    await assertSucceeds(env.authenticatedContext('grafik').storage().ref('fotos/b1/0.jpg').delete())
  })
  it('lesen nur über die Function, nie direkt – auch nicht fürs Team', async () => {
    await ablegen('fotos/b1/0.jpg')
    await assertFails(env.authenticatedContext('inhaber').storage().ref('fotos/b1/0.jpg').getMetadata())
    await assertFails(env.authenticatedContext('inhaber').storage().ref('fotos/b1').listAll())
  })
  it('niemand sonst: nicht öffentlich, nicht für fremde Bäckereien', async () => {
    await ablegen('fotos/b1/0.jpg')
    await assertFails(env.unauthenticatedContext().storage().ref('fotos/b1/0.jpg').getMetadata())
    await assertFails(env.authenticatedContext('fremd').storage().ref('fotos/b1/0.jpg').getMetadata())
    await assertFails(env.authenticatedContext('fremd').storage().ref('fotos/b1').listAll())
    await assertFails(env.authenticatedContext('fremd').storage().ref('fotos/b1/0.jpg').delete())
    await assertFails(jpeg('fremd', 'fotos/b1/1.jpg'))
    await assertFails(jpeg(null, 'fotos/b1/1.jpg'))
    await assertFails(jpeg('inhaber', 'fotos/b2/1.jpg'))
  })
  it('höchstens 24 Plätze, keiner wird überschrieben, nur JPEG bis 2 MB', async () => {
    await ablegen('fotos/b1/0.jpg')
    await assertFails(jpeg('inhaber', 'fotos/b1/0.jpg'))
    await assertFails(jpeg('inhaber', 'fotos/b1/24.jpg'))
    await assertFails(jpeg('inhaber', 'fotos/b1/07.jpg'))
    await assertFails(jpeg('inhaber', 'fotos/b1/abc.jpg'))
    await assertFails(hoch('inhaber', 'fotos/b1/1.jpg', 'image/png'))
    await assertFails(jpeg('inhaber', 'fotos/b1/1.jpg', new Uint8Array(2 * 1024 * 1024 + 1)))
  })
})

describe('Trennung der Bäckereien in Storage', () => {
  const ablegen = (pfad: string) => env.withSecurityRulesDisabled(async (ctx) => { await ctx.storage().ref(pfad).put(bild, { contentType: 'image/jpeg' }) })
  const nachbar = () => env.authenticatedContext('nachbar').storage()

  it.runIf(ohneProxy)('Gegenprobe: im eigenen Ordner geht es', async () => {
    await assertSucceeds(hoch('nachbar', 'logos/b2/abc.webp'))
    await assertSucceeds(hoch('nachbar', 'fotos/b2/0.jpg', 'image/jpeg'))
  })
  it('die Inhaberin einer anderen Bäckerei lädt nichts in fremde Ordner und löscht nichts', async () => {
    await ablegen('fotos/b1/0.jpg')
    await ablegen('logos/b1/abc.webp')
    await assertFails(hoch('nachbar', 'logos/b1/neu.webp'))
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
