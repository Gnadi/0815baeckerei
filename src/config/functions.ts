import { connectFunctionsEmulator, getFunctions, type Functions } from 'firebase/functions'
import { EMULATOR_HOST, firebaseApp, MIT_EMULATOR } from './firebase'

// Dieselbe Region wie functions/src/index.ts.
const REGION = 'europe-west3'
let functions: Functions | null = null

/**
 * App Check (reCAPTCHA Enterprise) belegt bei jedem Aufruf, dass er aus dieser Seite kommt.
 * Nur mit Schlüssel und nicht im Emulator; die Functions verlangen es erst, wenn
 * APP_CHECK_PFLICHT gesetzt ist. Das Modul wird nur geladen, wenn es gebraucht wird.
 */
const RECAPTCHA = import.meta.env.VITE_RECAPTCHA_ENTERPRISE_KEY
let appCheck: Promise<unknown> | null = null

export function mitAppCheck(): Promise<unknown> {
  if (!RECAPTCHA || MIT_EMULATOR) return Promise.resolve()
  appCheck ??= import('firebase/app-check').then(({ initializeAppCheck, ReCaptchaEnterpriseProvider }) =>
    initializeAppCheck(firebaseApp(), { provider: new ReCaptchaEnterpriseProvider(RECAPTCHA), isTokenAutoRefreshEnabled: true }))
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
