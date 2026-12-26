import type { Kontakt } from './neueBaeckerei'

// Vorlagen für Nachrichten, die die Bäckerei selbst verschickt (eigenes Mailprogramm) oder an
// Gemeinde- und Vereinsblätter gibt. Semmelpost sendet sie nicht und speichert keine Empfänger:
// Werbe-E-Mail braucht eine Einwilligung, und die Pflichten dazu tragen die, die sie versenden.

/**
 * Die Zeilen für den Fuß einer Nachricht: wer schreibt, wo, wie erreichbar. Ohne Angaben nur der Name.
 * Die Bezeichnungen kommen in der Sprache der Nachricht (Vorgabe: Deutsch).
 */
export function impressumZeilen(kontakt: Kontakt | null, name: string, bezeichnung = { tel: 'Tel.', uid: 'UID' }): string[] {
  const k = kontakt
  const ort = [k?.plz, k?.ort].map((s) => s?.trim()).filter(Boolean).join(' ')
  const zeilen = [
    k?.firma.trim() || name,
    [k?.strasse.trim(), ort].filter(Boolean).join(', '),
    [k?.telefon.trim() && `${bezeichnung.tel} ${k.telefon.trim()}`, k?.email.trim()].filter(Boolean).join(' · '),
    k?.uid.trim() && `${bezeichnung.uid} ${k.uid.trim()}`,
  ]
  return zeilen.filter((z): z is string => typeof z === 'string' && z !== '')
}

export interface MailTeile {
  /** „Werbung: “ – Werbe-Mails müssen schon im Betreff als Werbung erkennbar sein. */
  werbung: string
  anrede: string
  titel: string
  text: string
  /** „Hier bestellen: <link>“ */
  bestellen: string
  gruss: string
  unterschrift: string
  /** Hinweis, wie man sich abmeldet. */
  abmelden: string
  impressum: string[]
}

export function mailVorlage(t: MailTeile): { betreff: string; text: string } {
  const block = (...zeilen: string[]) => zeilen.map((z) => z.trim()).filter(Boolean).join('\n')
  return {
    betreff: `${t.werbung}${t.titel}`.trim(),
    text: [t.anrede, t.text, t.bestellen, block(t.gruss, t.unterschrift), t.abmelden, block(...t.impressum)]
      .map((a) => a.trim()).filter(Boolean).join('\n\n'),
  }
}

/** Öffnet das Mailprogramm mit Betreff und Text (ohne Empfänger – die trägt die Bäckerei in BCC ein). */
export const mailtoLink = (betreff: string, text: string) => `mailto:?subject=${encodeURIComponent(betreff)}&body=${encodeURIComponent(text)}`
