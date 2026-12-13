// Wer Semmelpost betreibt – für Impressum und Datenschutzerklärung der Plattform. Aus der
// Umgebung (.env, Vercel), damit keine echten Angaben im Repository stehen. Fehlen sie, zeigen
// die Seiten einen Hinweis, und scripts/prerender.mjs warnt beim Build.

const env = import.meta.env

export const BETREIBER = {
  name: env.VITE_BETREIBER_NAME ?? '',
  anschrift: env.VITE_BETREIBER_ANSCHRIFT ?? '',
  email: env.VITE_BETREIBER_EMAIL ?? '',
  uid: env.VITE_BETREIBER_UID ?? '',
  firmenbuch: env.VITE_BETREIBER_FIRMENBUCH ?? '',
  behoerde: env.VITE_BETREIBER_BEHOERDE ?? '',
  /** Der SMTP-Dienst hinter dem E-Mail-Versand, für die Datenschutzerklärung (z. B. „Brevo“). */
  maildienst: env.VITE_MAILDIENST ?? '',
}

export const betreiberVollstaendig = () => !!(BETREIBER.name && BETREIBER.anschrift && BETREIBER.email)
