// Wer in der Verwaltung was darf. Inhaber:innen dürfen alles; bei der Rolle „mitarbeit“
// hakt die Inhaberin pro Person an, welche Bereiche sie darf. Team und Adresse bleiben
// immer den Inhaber:innen vorbehalten. firestore.rules und die Functions prüfen dieselben
// Namen – wer hier einen Bereich ergänzt, ergänzt ihn dort mit.

export const RECHTE = ['bestellungen', 'sortiment', 'lieferung', 'stammdaten', 'auftritt', 'firmen'] as const
export type Recht = (typeof RECHTE)[number]

export type Rolle = 'inhaber' | 'mitarbeit'

/** Vorauswahl beim Einladen: Bestellungen bearbeiten, sonst nichts. */
export const STANDARD_RECHTE: Recht[] = ['bestellungen']

export interface Mitgliedschaft {
  rolle: Rolle
  rechte: Recht[]
}


/** Nur bekannte Rechte, jedes einmal, in fester Reihenfolge. */
export const bereinigeRechte = (roh: unknown): Recht[] =>
  RECHTE.filter((r) => Array.isArray(roh) && roh.includes(r))

export function darf(m: Mitgliedschaft | null, recht: Recht | 'team' | 'adresse'): boolean {
  if (!m) return false
  if (m.rolle === 'inhaber') return true
  return recht !== 'team' && recht !== 'adresse' && m.rechte.includes(recht)
}

/** Die Mitgliedschaft von `uid` aus einem Bäckerei-Dokument (`mitglieder`, `rechte`). */
export function mitgliedschaftAus(baeckerei: Record<string, unknown> | undefined, uid: string): Mitgliedschaft | null {
  const rolle = (baeckerei?.mitglieder as Record<string, unknown> | undefined)?.[uid]
  if (rolle !== 'inhaber' && rolle !== 'mitarbeit') return null
  const rechte = (baeckerei?.rechte as Record<string, unknown> | undefined)?.[uid]
  return { rolle, rechte: rolle === 'inhaber' ? [...RECHTE] : bereinigeRechte(rechte) }
}

/**
 * Die Bäckereien eines Kontos aus `konten/{uid}`. Früher stand dort genau eine Bäckerei
 * (`{ baeckereiId, slug, rolle }`), jetzt eine Sammlung; beides wird gelesen. Das alte Format bleibt, solange
 * ein bereits angelegtes Projekt Konten von vor der Umstellung haben kann – anlegen.ts schreibt es beim nächsten
 * Anlegen ohnehin ins neue Format um.
 */
export function kontoBaeckereien(roh: unknown): Record<string, { slug: string; rolle: Rolle }> {
  const d = (typeof roh === 'object' && roh !== null ? roh : {}) as Record<string, unknown>
  const ergebnis: Record<string, { slug: string; rolle: Rolle }> = {}
  if (typeof d.baeckereiId === 'string' && typeof d.slug === 'string') {
    ergebnis[d.baeckereiId] = { slug: d.slug, rolle: d.rolle === 'mitarbeit' ? 'mitarbeit' : 'inhaber' }
  }
  const neu = (typeof d.baeckereien === 'object' && d.baeckereien !== null ? d.baeckereien : {}) as Record<string, Record<string, unknown>>
  for (const [id, e] of Object.entries(neu)) {
    if (typeof e?.slug === 'string') ergebnis[id] = { slug: e.slug, rolle: e.rolle === 'mitarbeit' ? 'mitarbeit' : 'inhaber' }
  }
  return ergebnis
}
