// Die eigenen Kanäle einer Bäckerei (Instagram, Facebook, WhatsApp-Kanal, Google-Profil), als Links.
// Sie stehen öffentlich auf dem Zettel; deshalb nimmt jeder Kanal nur Adressen seines eigenen
// Anbieters, mit https und ohne Umwege (kein Weiterleitungs-Endpunkt). Dieselben Muster prüft
// firestore.rules (gueltigeKanaele) – beide gleich halten.

export const KANAELE_LINKS = ['instagram', 'facebook', 'whatsapp', 'google'] as const
export type KanalLink = (typeof KANAELE_LINKS)[number]
export type Kanaele = Record<KanalLink, string>

export const LEERE_KANAELE: Kanaele = { instagram: '', facebook: '', whatsapp: '', google: '' }

export const MAX_KANAL_LINK = 200

// Zeichen in Pfaden und Suchparametern; kein „#“, kein Leerzeichen, keine spitzen Klammern.
const PFAD = '[A-Za-z0-9._~%@+:=/&?-]'

export const KANAL_MUSTER: Record<KanalLink, RegExp> = {
  instagram: new RegExp(`^https://(www[.])?instagram[.]com/${PFAD}{1,150}$`),
  facebook: new RegExp(`^https://((www|m)[.])?facebook[.]com/${PFAD}{1,150}$`),
  whatsapp: /^https:\/\/(www[.])?whatsapp[.]com\/channel\/[A-Za-z0-9_-]{5,60}$/,
  // Profil- und Bewertungslinks von Google, nicht google.com/url (der leitet beliebig weiter).
  google: new RegExp(`^https://(g[.]page|maps[.]app[.]goo[.]gl)/${PFAD}{1,150}$|^https://((www|search)[.])?google[.](com|at|de)/(maps|local)/${PFAD}{1,150}$`),
}

/** Ein Link, bereinigt, oder null, wenn er für den Kanal nicht passt. Leer ist erlaubt („kein Link“). */
export function pruefeKanalLink(kanal: KanalLink, roh: unknown): string | null {
  if (typeof roh !== 'string') return null
  const s = roh.trim()
  if (s === '') return ''
  return s.length <= MAX_KANAL_LINK && KANAL_MUSTER[kanal].test(s) ? s : null
}

/** Aus Firestore oder dem Formular: gültige Links bleiben, alles andere wird leer. */
export function bereinigeKanaele(roh: unknown): Kanaele {
  const d = (typeof roh === 'object' && roh !== null ? roh : {}) as Record<string, unknown>
  const e = { ...LEERE_KANAELE }
  for (const k of KANAELE_LINKS) e[k] = pruefeKanalLink(k, d[k]) ?? ''
  return e
}

/** „instagram.com/kornblume“ – kurz genug für Flyer und Fußzeilen. */
export const kanalKurz = (url: string) => url.replace(/^https:\/\//, '').replace(/^www[.]/, '').replace(/\/$/, '')

/** Gibt es mindestens einen Link? */
export const hatKanaele = (k: Kanaele | null | undefined) => !!k && KANAELE_LINKS.some((x) => k[x] !== '')
