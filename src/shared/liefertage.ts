import type { Einstellungen, Wochentag } from './typen'
import { tagSchluessel } from './zeit'

// Alle Daten hier sind Uhrzeit „an der Wand“ in der Zeitzone der Bäckerei. Der Browser
// rechnet in seiner eigenen Zeitzone, und die Kund:innen wohnen neben der Bäckerei.
// Die Cloud Functions laufen in UTC: bevor sie diese Funktionen nutzen (Phase 3),
// müssen sie `jetzt` in die Zeitzone der Bäckerei umrechnen.

const MINUTE = 60_000
const STUNDE = 60 * MINUTE

/** "6:30" → [6, 30] */
export function uhrzeit(text: string): [number, number] {
  const [h, m] = text.split(':').map(Number)
  return [h || 0, m || 0]
}

function amTag(tag: Date, zeit: string, plusTage = 0): Date {
  const [h, m] = uhrzeit(zeit)
  const d = new Date(tag)
  d.setDate(d.getDate() + plusTage)
  d.setHours(h, m, 0, 0)
  return d
}

function tagesbeginn(d: Date): Date {
  const t = new Date(d)
  t.setHours(0, 0, 0, 0)
  return t
}

export function bestellschluss(liefertag: Date, e: Einstellungen): Date {
  return amTag(liefertag, e.bestellschluss.uhrzeit, -e.bestellschluss.tageVorher)
}

/** Erstes und Ende des letzten Lieferfensters an einem Liefertag. */
export function lieferzeit(liefertag: Date, e: Einstellungen): { beginn: Date; ende: Date } {
  const erstes = e.zeitfenster[0] ?? '7:00'
  const letztes = e.zeitfenster[e.zeitfenster.length - 1] ?? erstes
  return { beginn: amTag(liefertag, erstes), ende: new Date(amTag(liefertag, letztes).getTime() + e.fensterMinuten * MINUTE) }
}

export function backbeginn(liefertag: Date, e: Einstellungen): Date {
  return amTag(liefertag, e.backbeginn)
}

/** Fällt der Tag in einen Zeitraum, in dem die Bäckerei geschlossen hat? */
export function istGeschlossen(tag: Date, e: Pick<Einstellungen, 'geschlossen'>): boolean {
  const s = tagSchluessel(tag)
  return e.geschlossen.some((z) => z.von <= s && s <= z.bis)
}

/** Wird an diesem Tag geliefert? Der Wochentag muss passen, und die Bäckerei darf nicht geschlossen haben. */
export function istLiefertag(tag: Date, e: Pick<Einstellungen, 'liefertage' | 'geschlossen'>): boolean {
  return e.liefertage.includes(tag.getDay() as Wochentag) && !istGeschlossen(tag, e)
}

/** Schließzeiten, die heute noch nicht vorbei sind – für den Hinweis auf dem Zettel. */
export function kommendeSchliesszeiten(jetzt: Date, e: Pick<Einstellungen, 'geschlossen'>, anzahl = 3) {
  const heute = tagSchluessel(jetzt)
  return e.geschlossen.filter((z) => z.bis >= heute).slice(0, anzahl)
}

// Weiter als zwei Monate schaut niemand voraus; die Grenze schützt vor Einstellungen ohne Liefertage.
const HORIZONT_TAGE = 62

/** Liefertage ab heute, an denen `jetzt` noch vor `grenze` des Tages liegt. */
function tageVor(jetzt: Date, e: Einstellungen, anzahl: number, grenze: (tag: Date) => Date): Date[] {
  const tage: Date[] = []
  const tag = tagesbeginn(jetzt)
  for (let i = 0; i <= HORIZONT_TAGE && tage.length < anzahl; i++) {
    const d = new Date(tag)
    d.setDate(d.getDate() + i)
    if (!istLiefertag(d, e)) continue
    if (jetzt.getTime() < grenze(d).getTime()) tage.push(d)
  }
  return tage
}

/** Die nächsten Liefertage, für die man jetzt noch bestellen kann. */
export function naechsteLiefertage(jetzt: Date, e: Einstellungen, anzahl = e.vorausTage): Date[] {
  return tageVor(jetzt, e, anzahl, (d) => bestellschluss(d, e))
}

/**
 * Liefertage, für die die Bäckerei selbst noch etwas eintragen kann (Anruf, Zettel im Geschäft):
 * auch nach dem Bestellschluss, aber nur, bis die Backstube anfängt – danach ist gebacken.
 * Zwei Liefertage mehr als auf dem Zettel, weil Stammkundschaft gern weiter vorausplant.
 */
export function eintragbareTage(jetzt: Date, e: Einstellungen): Date[] {
  return tageVor(jetzt, e, e.vorausTage + 2, (d) => backbeginn(d, e))
}

/**
 * offen: es kann noch bestellt werden · zu: Bestellschluss vorbei, die Backstube schläft noch ·
 * backstube: es wird gebacken · unterwegs: Lieferfenster laufen · danke: heute ist alles ausgeliefert
 */
export type Phase = 'offen' | 'zu' | 'backstube' | 'unterwegs' | 'danke'

export interface TagesStand {
  phase: Phase
  /** Der Liefertag, um den es gerade geht. */
  liefertag: Date
  /** 0…1 innerhalb der Phase (für die Ablaufleiste und die Backstube). */
  fortschritt: number
}

// So lange nach der letzten Lieferung bleibt der Zettel beim „Guten Appetit“.
const DANKE_STUNDEN = 4

const anteil = (jetzt: Date, von: Date, bis: Date) =>
  Math.min(1, Math.max(0, (jetzt.getTime() - von.getTime()) / Math.max(1, bis.getTime() - von.getTime())))

/**
 * Wo steht der nächste Liefertag gerade? Das ist der erste Liefertag ab heute, dessen
 * „Guten Appetit“ noch nicht vorbei ist – auch wenn er schon nicht mehr bestellbar ist.
 */
export function tagesStand(jetzt: Date, e: Einstellungen): TagesStand | null {
  const tag = tagesbeginn(jetzt)
  for (let i = 0; i <= HORIZONT_TAGE; i++) {
    const d = new Date(tag)
    d.setDate(d.getDate() + i)
    if (!istLiefertag(d, e)) continue
    const { beginn, ende } = lieferzeit(d, e)
    const schluss = bestellschluss(d, e)
    const ofen = backbeginn(d, e)
    const t = jetzt.getTime()
    if (t >= ende.getTime() + DANKE_STUNDEN * STUNDE) continue
    if (t < schluss.getTime()) {
      return { phase: 'offen', liefertag: d, fortschritt: anteil(jetzt, new Date(schluss.getTime() - 48 * STUNDE), schluss) }
    }
    if (t < ofen.getTime()) return { phase: 'zu', liefertag: d, fortschritt: anteil(jetzt, schluss, ofen) }
    if (t < beginn.getTime()) return { phase: 'backstube', liefertag: d, fortschritt: anteil(jetzt, ofen, beginn) }
    if (t < ende.getTime()) return { phase: 'unterwegs', liefertag: d, fortschritt: anteil(jetzt, beginn, ende) }
    return { phase: 'danke', liefertag: d, fortschritt: anteil(jetzt, ende, new Date(ende.getTime() + DANKE_STUNDEN * STUNDE)) }
  }
  return null
}

export function gleicherTag(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

/**
 * Liefertage kurz, mit Montag zuerst: drei und mehr aufeinanderfolgende Tage als Spanne („Di–So“),
 * sonst einzeln („Sa, So“). Auf Werbung liest sich eine lange Aufzählung schlecht.
 */
export function tageKurz(tage: readonly number[], name: (wochentag: number) => string): string {
  const pos = [...new Set(tage)].map((w) => (w + 6) % 7).sort((x, y) => x - y)
  const gruppen: number[][] = []
  for (const p of pos) {
    const letzte = gruppen.at(-1)
    if (letzte && letzte.at(-1) === p - 1) letzte.push(p)
    else gruppen.push([p])
  }
  const tag = (p: number) => name((p + 1) % 7)
  return gruppen.flatMap((g) => (g.length >= 3 ? [`${tag(g[0])}–${tag(g.at(-1)!)}`] : g.map(tag))).join(', ')
}
