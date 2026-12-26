/**
 * Eine E-Mail-Adresse, wie Formulare und Functions sie annehmen: etwas@etwas.etwas, ohne Leerzeichen. Dasselbe
 * Muster steht in firestore.rules (Impressum, Benachrichtigung). Strenger ist nur der Versand (functions/src/versand.ts,
 * gegen Header-Injection), großzügiger die Suche nach Kundendaten (functions/src/kundendaten.ts: auch alte Adressen).
 */
export const EMAIL_MUSTER = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
