/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_HAUPTDOMAIN?: string
  readonly VITE_USE_EMULATOR?: string
  readonly VITE_FIREBASE_API_KEY?: string
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string
  readonly VITE_FIREBASE_PROJECT_ID?: string
  readonly VITE_FIREBASE_APP_ID?: string
  readonly VITE_FIREBASE_STORAGE_BUCKET?: string
  /** reCAPTCHA-Enterprise-Schlüssel für App Check; ohne ihn bleibt App Check aus. */
  readonly VITE_RECAPTCHA_ENTERPRISE_KEY?: string
  /** Betreiber:in von Semmelpost, für Impressum und Datenschutzerklärung (src/config/betreiber.ts). */
  readonly VITE_BETREIBER_NAME?: string
  readonly VITE_BETREIBER_ANSCHRIFT?: string
  readonly VITE_BETREIBER_EMAIL?: string
  readonly VITE_BETREIBER_UID?: string
  readonly VITE_BETREIBER_FIRMENBUCH?: string
  readonly VITE_BETREIBER_BEHOERDE?: string
  readonly VITE_MAILDIENST?: string
}
