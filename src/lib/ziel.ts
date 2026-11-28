import { istSlug } from '../shared/subdomain'

// Welche Seite zeigt diese Adresse? Läuft im Browser vor dem ersten Rendern. index.html
// baut die Unterscheidung Plattform/Bäckerei als kleines Inline-Skript nach, damit der
// vorgerenderte Inhalt der Plattform auf einer Bäckerei-Adresse nicht aufblitzt.

export const HAUPTDOMAIN: string = import.meta.env.VITE_HAUPTDOMAIN || 'semmelpost.at'

export type Ziel =
  | { art: 'plattform' }
  /** `basis` ist der Pfad, unter dem der Router der Bäckerei hängt ('' auf der Subdomain). */
  | { art: 'baeckerei'; slug: string; basis: string; demo: boolean }

/**
 * Die Bäckerei aus der Subdomain: `huber.semmelpost.at` und zum Entwickeln
 * `huber.localhost`. Vercel-Vorschauen (`*.vercel.app`) haben keine Wildcard-Subdomains;
 * dort und überall sonst gilt der Pfad `/b/<slug>`.
 */
export function slugAusHost(hostname: string, hauptdomain = HAUPTDOMAIN): string | null {
  const host = hostname.toLowerCase()
  for (const basis of [hauptdomain, 'localhost']) {
    if (!host.endsWith(`.${basis}`)) continue
    const rest = host.slice(0, -basis.length - 1)
    if (rest === 'www' || rest.includes('.') || !istSlug(rest)) return null
    return rest
  }
  return null
}

export function zielAus(hostname: string, pfad: string, hauptdomain = HAUPTDOMAIN): Ziel {
  const ausHost = slugAusHost(hostname, hauptdomain)
  if (ausHost) return { art: 'baeckerei', slug: ausHost, basis: '', demo: ausHost === 'demo' }
  if (pfad === '/demo' || pfad.startsWith('/demo/')) return { art: 'baeckerei', slug: 'demo', basis: '/demo', demo: true }
  const treffer = pfad.match(/^\/b\/([^/]+)(?:\/|$)/)
  if (treffer && istSlug(treffer[1])) return { art: 'baeckerei', slug: treffer[1], basis: `/b/${treffer[1]}`, demo: false }
  return { art: 'plattform' }
}

/** Die öffentliche Adresse einer Bäckerei, wie sie auf Flyern steht. */
export const adresseVon = (slug: string, hauptdomain = HAUPTDOMAIN) => `${slug}.${hauptdomain}`

/** Link zur Plattform-Startseite – von der Subdomain aus auf die Hauptdomain. */
export function plattformUrl(ort: Pick<Location, 'hostname' | 'protocol' | 'port'>, hauptdomain = HAUPTDOMAIN): string {
  if (!slugAusHost(ort.hostname, hauptdomain)) return '/'
  const basis = ort.hostname.endsWith(`.${hauptdomain}`) ? hauptdomain : 'localhost'
  return `${ort.protocol}//${basis}${ort.port ? `:${ort.port}` : ''}/`
}

/**
 * Link zu einer Seite der Bäckerei (`pfad` z. B. '/verwaltung'). Auf der Hauptdomain und unter
 * localhost über die Subdomain; wo es keine Wildcard-Subdomains gibt (Vercel-Vorschauen,
 * IP-Adressen) über den Pfad /b/<slug>.
 */
export function baeckereiUrl(slug: string, pfad: string, ort: Pick<Location, 'hostname' | 'protocol' | 'port'>, hauptdomain = HAUPTDOMAIN): string {
  const host = ort.hostname.toLowerCase()
  const port = ort.port ? `:${ort.port}` : ''
  const aufHauptdomain = host === hauptdomain || host.endsWith(`.${hauptdomain}`)
  if (aufHauptdomain) return `${ort.protocol}//${slug}.${hauptdomain}${port}${pfad}`
  if (host === 'localhost' || host.endsWith('.localhost')) return `${ort.protocol}//${slug}.localhost${port}${pfad}`
  return `/b/${slug}${pfad}`
}
