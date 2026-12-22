import type { Firestore } from 'firebase-admin/firestore'
import { MAIL } from './mail'

// Verschickt die Dokumente aus `mail/`. Das hat früher die Firebase-Erweiterung „Trigger Email“
// getan, die Google abschaltet (31. März 2027). Das Dokumentformat ist geblieben (`to`, `replyTo`,
// `message`, `delivery`), damit `mail.ts` und `aufraeumen.ts` nichts davon merken.
// Wie die anderen Module: Firestore und der Postausgang kommen als Parameter (tests/emulator/),
// hier wird zur Laufzeit nichts aus firebase-admin oder nodemailer importiert.

export interface Ausgehend {
  from: string
  to: string
  replyTo?: string
  subject: string
  text: string
  html: string
}

/** Der SMTP-Zugang; im Test eine Attrappe. */
export interface Postausgang {
  senden(mail: Ausgehend): Promise<void>
}

/** Nach so vielen Fehlversuchen gibt die Function auf (Zustand ERROR). */
export const MAX_VERSUCHE = 5
/** Ein Dokument, das so lange im Zustand PROCESSING steht, ist liegen geblieben (Function abgestürzt). */
const HAENGT_MINUTEN = 10
const STAPEL = 50

// Eine einzige Adresse, ohne Anzeigenamen, Kommas oder Zeilenumbrüche: Das Dokument kommt
// nur von Functions, aber ein Fehler dort soll nie ein Mail an mehrere Empfänger:innen auslösen.
const ADRESSE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/

export type Ergebnis = 'gesendet' | 'spaeter' | 'aufgegeben' | 'uebersprungen' | 'ungueltig'

const alsMillis = (wert: unknown): number | null => {
  const t = wert as { toDate?: () => Date } | Date | undefined | null
  if (t instanceof Date) return t.getTime()
  return t?.toDate?.().getTime() ?? null
}

function lese(daten: Record<string, unknown>): Omit<Ausgehend, 'from'> | null {
  const m = daten.message as Record<string, unknown> | undefined
  const to = daten.to
  const replyTo = daten.replyTo
  if (typeof to !== 'string' || !ADRESSE.test(to)) return null
  if (replyTo !== undefined && replyTo !== '' && (typeof replyTo !== 'string' || !ADRESSE.test(replyTo))) return null
  if (!m || typeof m.subject !== 'string' || typeof m.text !== 'string' || typeof m.html !== 'string') return null
  if (!m.subject || /[\r\n]/.test(m.subject)) return null
  return { to, ...(replyTo ? { replyTo: replyTo as string } : {}), subject: m.subject, text: m.text, html: m.html }
}

/**
 * E-Mail-Adressen unkenntlich machen: SMTP-Fehler enthalten oft den Empfänger („Recipient address
 * rejected: <x@y>“), und Fehlertexte landen im Log und im Dokument.
 */
export const ohneAdressen = (text: string) => text.replace(/[^\s<>"'(),;:]+@([^\s<>"'(),;:]+)/g, '…@$1')
const kurz = (fehler: unknown) => ohneAdressen(String((fehler as Error)?.message ?? fehler)).slice(0, 300)

/**
 * Was nach dem Versand stehen bleibt: Zustand und Zeit, die Domain des Empfängers – nicht der Inhalt.
 * Die E-Mails enthalten Name, Adresse, Lieferhinweis und Links mit Klartext-Schlüsseln, die sonst nur
 * als Hash gespeichert sind.
 */
const nurNachweis = (to: unknown) => ({ message: null, to: typeof to === 'string' ? ohneAdressen(to) : null, replyTo: null })

/**
 * Verschickt eine E-Mail genau einmal, auch wenn der Trigger doppelt auslöst: Zuerst wird das
 * Dokument in einer Transaktion auf PROCESSING gesetzt, wer es dabei schon verarbeitet oder
 * erledigt findet, tut nichts. Schlägt der Versand fehl, bleibt es auf RETRY, und `wiederhole`
 * versucht es in der nächsten Runde der regelmäßigen Function noch einmal.
 */
export async function versende(db: Firestore, id: string, post: Postausgang, von: string, jetzt = new Date()): Promise<Ergebnis> {
  const ref = db.collection(MAIL).doc(id)
  const beansprucht = await db.runTransaction(async (t) => {
    const d = await t.get(ref)
    if (!d.exists) return null
    const daten = d.data() as Record<string, unknown>
    const lieferung = (daten.delivery ?? {}) as Record<string, unknown>
    const zustand = lieferung.state
    if (zustand === 'SUCCESS' || zustand === 'ERROR') return null
    if (zustand === 'PROCESSING') {
      const seit = alsMillis(lieferung.startTime)
      if (seit !== null && jetzt.getTime() - seit < HAENGT_MINUTEN * 60_000) return null
    }
    const versuche = Number(lieferung.attempts ?? 0) + 1
    t.update(ref, { 'delivery.state': 'PROCESSING', 'delivery.startTime': jetzt, 'delivery.attempts': versuche })
    return { daten, versuche }
  })
  if (!beansprucht) return 'uebersprungen'

  const mail = lese(beansprucht.daten)
  if (!mail) {
    await ref.update({ 'delivery.state': 'ERROR', 'delivery.endTime': jetzt, 'delivery.error': 'ungueltig' })
    return 'ungueltig'
  }
  try {
    await post.senden({ from: von, ...mail })
    await ref.update({ 'delivery.state': 'SUCCESS', 'delivery.endTime': jetzt, 'delivery.error': null, ...nurNachweis(beansprucht.daten.to) })
    return 'gesendet'
  } catch (fehler) {
    const aufgeben = beansprucht.versuche >= MAX_VERSUCHE
    await ref.update({
      'delivery.state': aufgeben ? 'ERROR' : 'RETRY',
      'delivery.error': kurz(fehler),
      ...(aufgeben ? { 'delivery.endTime': jetzt, ...nurNachweis(beansprucht.daten.to) } : {}),
    })
    return aufgeben ? 'aufgegeben' : 'spaeter'
  }
}

/** Zweiter Anlauf für E-Mails im Zustand RETRY und für liegen gebliebene (PROCESSING). */
export async function wiederhole(db: Firestore, post: Postausgang, von: string, jetzt = new Date()): Promise<Record<Ergebnis, number>> {
  const zaehler: Record<Ergebnis, number> = { gesendet: 0, spaeter: 0, aufgegeben: 0, uebersprungen: 0, ungueltig: 0 }
  const offen = await db.collection(MAIL).where('delivery.state', 'in', ['RETRY', 'PROCESSING']).limit(STAPEL).get()
  for (const d of offen.docs) zaehler[await versende(db, d.id, post, von, jetzt)]++
  return zaehler
}
