// Löschfristen für Daten der Kundschaft. Die Function `regelmaessig` löscht danach
// (functions/src/aufraeumen.ts), und die Datenschutzerklärung nennt dieselben Zahlen
// (src/seiten/Recht.tsx). Wer in den Functions andere Fristen einstellt
// (LOESCHFRIST_*), muss sie hier mitändern.
export const LOESCHFRISTEN = { bestellungenMonate: 13, abosMonate: 3, einladungenTage: 30 }
