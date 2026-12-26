// Wer Semmelpost betreibt – für Impressum und Datenschutzerklärung der Plattform. Die Angaben stehen hier im Code,
// nicht in Umgebungsvariablen: Sie sind öffentlich (Impressum) und für jede Umgebung gleich. Solange sie leer sind,
// zeigen Impressum und Datenschutz einen Hinweis. Vor dem Start eintragen; Name, Anschrift und E-Mail sind Pflicht.

const env = import.meta.env

export const BETREIBER = {
  name: '',
  anschrift: '',
  email: '',
  uid: '',
  firmenbuch: '',
  behoerde: '',
  /** Der SMTP-Dienst hinter dem E-Mail-Versand, für die Datenschutzerklärung (z. B. „Brevo“). */
  maildienst: env.VITE_MAILDIENST ?? '',
}

export const betreiberVollstaendig = () => !!(BETREIBER.name && BETREIBER.anschrift && BETREIBER.email)
