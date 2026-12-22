// Löschfristen für Daten der Kundschaft. Die Function `regelmaessig` löscht danach
// (functions/src/aufraeumen.ts), und die Datenschutzerklärung nennt dieselben Zahlen
// (src/seiten/Recht.tsx). Wer in den Functions andere Fristen einstellt
// (LOESCHFRIST_*), muss sie hier mitändern.
export const LOESCHFRISTEN = { bestellungenMonate: 13, abosMonate: 3, einladungenTage: 30 }

/**
 * So lange nach dem Liefertag zeigt der Link einer Bestellung Name, Adresse und Lieferhinweis. Danach nur
 * noch, was bestellt war: Ein alter Link (weitergeleitete E-Mail, Verlauf) soll keine Adresse mehr verraten.
 * „Wieder bestellen“ füllt dann nur noch die Produkte vor.
 */
export const LINK_PERSONENDATEN_TAGE = 30
