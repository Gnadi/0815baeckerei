import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app'

// Firebase wird erst geladen, wenn eine Seite es braucht (Bäckerei-Zettel, Verwaltung).
// Die Startseite der Plattform kommt ohne aus.

const env = import.meta.env

export const MIT_EMULATOR = env.VITE_USE_EMULATOR === 'true'

// Gegen den Emulator reichen Platzhalter; die Projekt-ID muss zu .firebaserc passen.
const konfiguration = {
  apiKey: env.VITE_FIREBASE_API_KEY || 'demo-key',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'demo-semmelpost.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'demo-semmelpost',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || 'demo-semmelpost.appspot.com',
  appId: env.VITE_FIREBASE_APP_ID || 'demo-app',
}

export function firebaseApp(): FirebaseApp {
  return getApps().length ? getApp() : initializeApp(konfiguration)
}

/** Der Emulator läuft auf dem Rechner, auch wenn die Seite unter huber.localhost aufgerufen wird. */
export const EMULATOR_HOST = '127.0.0.1'
