import { browserLocalPersistence, connectAuthEmulator, indexedDBLocalPersistence, initializeAuth, type Auth } from 'firebase/auth'
import { EMULATOR_HOST, firebaseApp, MIT_EMULATOR } from './firebase'

// initializeAuth statt getAuth: ohne Popup-/Redirect-Anmeldung (nur E-Mail und Passwort)
// bleibt der Code dafür draußen. Angemeldet bleibt man pro Adresse, also pro Bäckerei.
let auth: Auth | null = null

export function firebaseAuth(): Auth {
  if (!auth) {
    auth = initializeAuth(firebaseApp(), { persistence: [indexedDBLocalPersistence, browserLocalPersistence] })
    if (MIT_EMULATOR) connectAuthEmulator(auth, `http://${EMULATOR_HOST}:9099`, { disableWarnings: true })
  }
  return auth
}
