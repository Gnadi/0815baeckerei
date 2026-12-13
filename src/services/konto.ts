import {
  createUserWithEmailAndPassword, onAuthStateChanged, reload, sendEmailVerification,
  sendPasswordResetEmail, signInWithEmailAndPassword, signOut,
} from 'firebase/auth'
import { firebaseAuth } from '../config/auth'
import { grundAusNachricht } from './fehlergrund'

// Konten gibt es nur für Bäckereien. Die Kundschaft bestellt ohne Anmeldung.

export interface Konto {
  uid: string
  email: string
  bestaetigt: boolean
}

const alsKonto = (u: { uid: string; email: string | null; emailVerified: boolean } | null): Konto | null =>
  u ? { uid: u.uid, email: u.email ?? '', bestaetigt: u.emailVerified } : null

/** Meldet jede Änderung der Anmeldung; gibt die Abmeldefunktion des Beobachters zurück. */
export function beobachteKonto(rueckruf: (k: Konto | null) => void): () => void {
  return onAuthStateChanged(firebaseAuth(), (u) => rueckruf(alsKonto(u)))
}

/** E-Mails von Firebase (Bestätigung, Passwort) in der Sprache der Oberfläche. */
export function setzeMailSprache(sprache: string) {
  firebaseAuth().languageCode = sprache
}

/**
 * `weiter` ist die Seite, auf die der Link in der Bestätigungs-E-Mail zurückführt. Sie muss
 * in Firebase als autorisierte Domain eingetragen sein – deshalb die Hauptdomain, nicht die
 * Adresse einer Bäckerei (Wildcards gibt es dort nicht).
 */
export async function registrieren(email: string, passwort: string, weiter: string): Promise<void> {
  const { user } = await createUserWithEmailAndPassword(firebaseAuth(), email.trim(), passwort)
  await sendEmailVerification(user, { url: weiter })
}

export async function bestaetigungSenden(weiter: string): Promise<void> {
  const user = firebaseAuth().currentUser
  if (user) await sendEmailVerification(user, { url: weiter })
}

/**
 * Fragt Firebase, ob die Adresse inzwischen bestätigt ist, und holt dann ein frisches Token –
 * die Function baeckereiAnlegen liest die Bestätigung aus dem Token, nicht aus dem Konto.
 */
export async function pruefeBestaetigung(): Promise<boolean> {
  const user = firebaseAuth().currentUser
  if (!user) return false
  await reload(user)
  if (user.emailVerified) await user.getIdToken(true)
  return user.emailVerified
}

export async function anmelden(email: string, passwort: string): Promise<void> {
  await signInWithEmailAndPassword(firebaseAuth(), email.trim(), passwort)
}

export async function abmelden(): Promise<void> {
  await signOut(firebaseAuth())
}

/** Sagt nie, ob es ein Konto gibt: Die Oberfläche meldet in jedem Fall „Mail ist unterwegs“. */
export async function passwortVergessen(email: string, weiter: string): Promise<void> {
  try {
    await sendPasswordResetEmail(firebaseAuth(), email.trim(), { url: weiter })
  } catch (fehler) {
    if (fehlerCode(fehler) !== 'auth/user-not-found') throw fehler
  }
}

/** Der Code eines Firebase-Fehlers („auth/wrong-password“) oder der Grund einer Function. */
export function fehlerCode(fehler: unknown): string {
  if (typeof fehler !== 'object' || fehler === null) return 'unbekannt'
  const f = fehler as { code?: unknown; message?: unknown }
  // Functions melden ihren Grund als Nachricht (siehe functions/src/index.ts).
  if (typeof f.code === 'string' && f.code.startsWith('functions/') && typeof f.message === 'string') return grundAusNachricht(f.message)
  return typeof f.code === 'string' ? f.code : 'unbekannt'
}
