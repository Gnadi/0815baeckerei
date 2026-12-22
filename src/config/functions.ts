import { connectFunctionsEmulator, getFunctions, type Functions } from 'firebase/functions'
import { EMULATOR_HOST, firebaseApp, MIT_EMULATOR } from './firebase'

// Dieselbe Region wie functions/src/index.ts.
const REGION = 'europe-west3'
let functions: Functions | null = null

/**
 * App Check (reCAPTCHA Enterprise) belegt bei jedem Aufruf, dass er aus dieser Seite kommt.
 * Nur mit Schlüssel und nicht im Emulator; die Functions verlangen es, außer APP_CHECK_PFLICHT
 * ist ausdrücklich false (nur im Emulator). Das Modul wird nur geladen, wenn es gebraucht wird.
 */
const RECAPTCHA = import.meta.env.VITE_RECAPTCHA_ENTERPRISE_KEY
let appCheck: Promise<unknown> | null = null

export function mitAppCheck(): Promise<unknown> {
  if (!RECAPTCHA || MIT_EMULATOR) return Promise.resolve()
  appCheck ??= import('firebase/app-check').then(({ initializeAppCheck, ReCaptchaEnterpriseProvider }) =>
    initializeAppCheck(firebaseApp(), { provider: new ReCaptchaEnterpriseProvider(RECAPTCHA), isTokenAutoRefreshEnabled: true }))
  // Lädt das Modul nicht (kurz offline, neues Deployment), soll der nächste Versuch es neu laden –
  // sonst schlüge jeder weitere Aufruf sofort fehl, bis die Seite neu geladen wird.
  appCheck.catch(() => { appCheck = null })
  return appCheck
}

export function firebaseFunctions(): Functions {
  if (!functions) {
    functions = getFunctions(firebaseApp(), REGION)
    if (MIT_EMULATOR) connectFunctionsEmulator(functions, EMULATOR_HOST, 5001)
  }
  return functions
}

export { httpsCallable } from 'firebase/functions'

/** Ein Fehler wie aus httpsCallable: `code` z. B. „functions/invalid-argument“, `message` der Grund der Function. */
export class AufrufFehler extends Error {
  constructor(readonly code: string, message: string) { super(message) }
}

/**
 * Eine Callable Function aufrufen und dabei melden, wie viel der Anfrage schon hochgeladen ist (0 bis 1).
 * httpsCallable kann das nicht; für Fotos vom Handy will man aber sehen, dass es vorangeht. Das Protokoll
 * ist das dokumentierte von onCall: POST mit `{ data }`, Antwort `{ result }` oder `{ error: { status, message } }`.
 * Das ID-Token gibt der Aufrufer mit: Firebase Auth soll nicht über dieses Modul auf den Bestellzettel kommen.
 */
export function rufeMitFortschritt<E, A>(name: string, eingabe: E, token: string | undefined, fortschritt: (anteil: number) => void): Promise<A> {
  const { projectId } = firebaseApp().options
  const url = MIT_EMULATOR
    ? `http://${EMULATOR_HOST}:5001/${projectId}/${REGION}/${name}`
    : `https://${REGION}-${projectId}.cloudfunctions.net/${name}`
  return new Promise<A>((fertig, fehler) => {
    const anfrage = new XMLHttpRequest()
    anfrage.open('POST', url)
    anfrage.setRequestHeader('Content-Type', 'application/json')
    if (token) anfrage.setRequestHeader('Authorization', `Bearer ${token}`)
    anfrage.upload.onprogress = (e) => { if (e.lengthComputable && e.total) fortschritt(e.loaded / e.total) }
    anfrage.onerror = () => fehler(new AufrufFehler('functions/unavailable', 'keine-verbindung'))
    anfrage.ontimeout = anfrage.onerror
    anfrage.onload = () => {
      let antwort: { result?: A; error?: { status?: string; message?: string } } = {}
      try { antwort = JSON.parse(anfrage.responseText) } catch { /* bleibt leer, unten ein Fehler mit dem HTTP-Status */ }
      if (anfrage.status === 200 && 'result' in antwort) return fertig(antwort.result as A)
      const status = (antwort.error?.status ?? `http-${anfrage.status}`).toLowerCase().replace(/_/g, '-')
      fehler(new AufrufFehler(`functions/${status}`, antwort.error?.message ?? anfrage.statusText))
    }
    anfrage.send(JSON.stringify({ data: eingabe }))
  })
}
