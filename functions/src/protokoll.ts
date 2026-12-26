// Fehler aus den Modulen, die firebase-functions nicht zur Laufzeit importieren (tests/emulator/ lädt sie
// direkt). Cloud Logging liest JSON-Zeilen auf stderr als strukturierte Einträge; mit `severity: ERROR` und dem
// Stacktrace im Text erkennt Error Reporting sie und ein Alarm kann darauf zeigen (docs/BETRIEB.md).

export function meldeFehler(text: string, fehler: unknown, felder: Record<string, unknown> = {}) {
  const f = fehler instanceof Error ? fehler : new Error(String(fehler))
  console.error(JSON.stringify({ severity: 'ERROR', message: `${text}: ${f.stack ?? f.message}`, ...felder }))
}
