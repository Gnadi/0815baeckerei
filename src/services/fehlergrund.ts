/**
 * Functions melden ihren Grund als Nachricht („voll“). Das Firebase-SDK hängt dem Text den HTTP-Status
 * an („voll [429]“); ohne ihn zu entfernen findet die Oberfläche keinen Text zum Grund und zeigt nur die
 * allgemeine Fehlermeldung.
 */
export function grundAusNachricht(nachricht: unknown): string {
  if (typeof nachricht !== 'string' || nachricht === '') return 'unbekannt'
  return nachricht.replace(/\s*\[\d{3}\]$/, '')
}
