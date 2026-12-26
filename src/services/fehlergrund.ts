/**
 * Functions melden ihren Grund als Nachricht („voll“). Das Firebase-SDK hängt dem Text den HTTP-Status
 * an („voll [429]“); ohne ihn zu entfernen findet die Oberfläche keinen Text zum Grund und zeigt nur die
 * allgemeine Fehlermeldung.
 */
export function grundAusNachricht(nachricht: unknown): string {
  if (typeof nachricht !== 'string' || nachricht === '') return 'unbekannt'
  return nachricht.replace(/\s*\[\d{3}\]$/, '')
}

/**
 * Der Grund eines Fehlers als Schlüssel für die Fehlertexte. Hier und nicht in services/konto.ts: Die Seiten der
 * Kundschaft (Zettel, Bestellung, Abo) brauchen ihn auch und sollen dafür nicht Firebase Auth laden.
 * Netz- und Serverfehler der Functions bleiben ihr Code („functions/unavailable“), sonst steht der Grund in der
 * Nachricht (functions/src/index.ts). Fehler von Auth und Firestore haben nur ihren Code („auth/…“).
 */
export function fehlerCode(fehler: unknown): string {
  if (typeof fehler !== 'object' || fehler === null) return 'unbekannt'
  const f = fehler as { code?: unknown; message?: unknown }
  if (f.code === 'functions/unavailable' || f.code === 'functions/internal') return f.code
  if (typeof f.code === 'string' && f.code.startsWith('functions/')) return grundAusNachricht(f.message)
  return typeof f.code === 'string' ? f.code : 'unbekannt'
}
