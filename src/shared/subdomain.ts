// Die Adresse einer Bäckerei: `<slug>.semmelpost.at`.
// Die Function baeckereiAnlegen vergibt die Slugs (Registry `subdomains/{slug}`) und
// prüft dabei genau diese Regeln; das Formular nutzt sie nur, um früh Bescheid zu geben.

/** Ein DNS-Label: Kleinbuchstaben, Ziffern, Bindestrich, nicht am Rand, 2–40 Zeichen. */
export const SLUG_MUSTER = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])$/

/**
 * Adressen, die nach dem Dienst selbst aussehen. `login.semmelpost.at` wäre eine fertige
 * Phishing-Seite, `demo` ist die Demo-Bäckerei, und Namen wie `api` oder `www` braucht womöglich die Plattform selbst.
 */
export const RESERVIERT = [
  'www', 'api', 'app', 'admin', 'login', 'auth', 'konto', 'account', 'verwaltung', 'support', 'hilfe', 'help',
  'mail', 'status', 'billing', 'security', 'semmelpost', 'demo', 'static', 'assets', 'cdn', 'b',
  // Namen, die für E-Mail und Outlook-Einrichtung in der DNS-Zone der Plattform stehen.
  'email', 'autodiscover', 'lyncdiscover', 'msoid', 'sip', 'smtp', 'imap', 'webmail', 'img', 'r',
]

export const istSlug = (s: string) => SLUG_MUSTER.test(s)
export const istReserviert = (s: string) => RESERVIERT.includes(s)

/** „Bäckerei Müller & Söhne“ → „baeckerei-mueller-soehne“ */
export function slugAus(name: string): string {
  return name
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '')
}
