import type { VerwaltetesAbo } from '../services/abos'
import type { VerwalteteBestellung } from '../services/pruefeBestellung'
import { istGeschlossen, istLiefertag } from '../shared/liefertage'
import type { Einstellungen } from '../shared/typen'
import { ausSchluessel, tagSchluessel } from '../shared/zeit'

// Rechnet aus den Bestellungen einer Bäckerei, was Übersicht und Auswertung zeigen. Nur reine
// Funktionen, damit sie ohne Firestore und Browser testbar sind. Gezählt wird immer ohne
// Stornos, außer wo es ausdrücklich um Stornos geht.

export type Zeitraum = '4w' | '12w' | '12m'

export interface Spanne {
  /** Erster und letzter Liefertag, je einschließlich ("2026-11-02"). */
  von: string
  bis: string
}

export interface Fenster {
  jetzt: Spanne
  davor: Spanne
  /** Säulen je Woche (Montag) oder je Monat. */
  eimer: 'woche' | 'monat'
}

const plusTage = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const montag = (d: Date) => plusTage(d, -((d.getDay() + 6) % 7))

/**
 * Die letzten abgeschlossenen Wochen (Montag bis Sonntag) oder Monate und gleich viele davor.
 * Die laufende Woche zählt nicht mit: Gegen volle Wochen verglichen sähe jeder Montag wie ein
 * Einbruch aus. Was gerade ansteht, zeigt die Planung in der Übersicht.
 */
export function fensterFuer(z: Zeitraum, heute: Date): Fenster {
  const tag = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate())
  if (z === '12m') {
    const bis = new Date(tag.getFullYear(), tag.getMonth(), 0)
    const von = new Date(tag.getFullYear(), tag.getMonth() - 12, 1)
    const vorVon = new Date(von.getFullYear() - 1, von.getMonth(), 1)
    return {
      jetzt: { von: tagSchluessel(von), bis: tagSchluessel(bis) },
      davor: { von: tagSchluessel(vorVon), bis: tagSchluessel(plusTage(von, -1)) },
      eimer: 'monat',
    }
  }
  const wochen = z === '4w' ? 4 : 12
  const bis = plusTage(montag(tag), -1)
  const von = plusTage(montag(tag), -7 * wochen)
  return {
    jetzt: { von: tagSchluessel(von), bis: tagSchluessel(bis) },
    davor: { von: tagSchluessel(plusTage(von, -7 * wochen)), bis: tagSchluessel(plusTage(von, -1)) },
    eimer: 'woche',
  }
}

/**
 * Die Spanne ab der ersten Bestellung darin: Liefertage, bevor eine Bäckerei Semmelpost genutzt
 * hat, würden sonst jeden Schnitt je Liefertag verwässern.
 */
export function abErsterBestellung(s: Spanne, bestellungen: Pick<VerwalteteBestellung, 'liefertag'>[]): Spanne {
  const erste = bestellungen.reduce<string | null>((m, b) => (inSpanne(b.liefertag, s) && (!m || b.liefertag < m) ? b.liefertag : m), null)
  return erste && erste > s.von ? { von: erste, bis: s.bis } : s
}

/** Der Eimer eines Liefertags: Montag der Woche ("2026-11-23") oder der Monat ("2026-11"). */
export function eimerVon(liefertag: string, art: Fenster['eimer']): string {
  if (art === 'monat') return liefertag.slice(0, 7)
  const d = ausSchluessel(liefertag)
  return d ? tagSchluessel(montag(d)) : liefertag
}

/** Alle Eimer einer Spanne in Reihenfolge – auch leere, damit keine Woche im Diagramm fehlt. */
export function eimerListe(s: Spanne, art: Fenster['eimer']): string[] {
  const von = ausSchluessel(s.von)
  const bis = ausSchluessel(s.bis)
  if (!von || !bis) return []
  const liste: string[] = []
  if (art === 'monat') {
    for (let d = new Date(von.getFullYear(), von.getMonth(), 1); d <= bis; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
      liste.push(tagSchluessel(d).slice(0, 7))
    }
  } else {
    for (let d = montag(von); d <= bis; d = plusTage(d, 7)) liste.push(tagSchluessel(d))
  }
  return liste
}

export function inSpanne(liefertag: string, s: Spanne): boolean {
  return liefertag >= s.von && liefertag <= s.bis
}
const gueltig = (b: VerwalteteBestellung) => b.status !== 'storniert'
const stueckVon = (b: VerwalteteBestellung) => b.positionen.reduce((n, p) => n + p.menge, 0)
const rund = (n: number) => Math.round(n * 100) / 100

/**
 * Wer bestellt hat, ohne zu wissen, wer es ist: die E-Mail, sonst Name und Adresse. Groß- und
 * Kleinschreibung und Leerzeichen zählen nicht.
 */
export function haushalt(b: Pick<VerwalteteBestellung, 'kunde' | 'adresse'>): string {
  const n = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')
  if (b.kunde.email.trim()) return `@${n(b.kunde.email)}`
  return [b.kunde.name, b.adresse.strasse, b.adresse.hausnummer, b.adresse.plz].map(n).join('|')
}

/** Liefertage der Spanne bis heute nach den heutigen Einstellungen – der Nenner für Durchschnitte. */
export function liefertageIn(s: Spanne, e: Pick<Einstellungen, 'liefertage' | 'geschlossen'>): string[] {
  const von = ausSchluessel(s.von)
  const bis = ausSchluessel(s.bis)
  const tage: string[] = []
  if (!von || !bis) return tage
  for (let d = von; d <= bis; d = plusTage(d, 1)) if (istLiefertag(d, e)) tage.push(tagSchluessel(d))
  return tage
}

export interface Kennzahlen {
  umsatz: number
  bestellungen: number
  stueck: number
  /** Ø Bestellwert; 0 ohne Bestellungen. */
  schnitt: number
  haushalte: number
  /** Anteil der Bestellungen von Haushalten, die im Zeitraum mehr als einmal bestellt haben (0…1). */
  stammAnteil: number
  storniert: number
  /** Stornos unter allen Bestellungen (0…1). */
  stornoQuote: number
}

export function kennzahlen(alle: VerwalteteBestellung[]): Kennzahlen {
  const ok = alle.filter(gueltig)
  const umsatz = rund(ok.reduce((s, b) => s + b.gesamt, 0))
  const proHaushalt = new Map<string, number>()
  for (const b of ok) proHaushalt.set(haushalt(b), (proHaushalt.get(haushalt(b)) ?? 0) + 1)
  const vonStamm = [...proHaushalt.values()].filter((n) => n > 1).reduce((s, n) => s + n, 0)
  const storniert = alle.length - ok.length
  return {
    umsatz,
    bestellungen: ok.length,
    stueck: ok.reduce((s, b) => s + stueckVon(b), 0),
    schnitt: ok.length ? rund(umsatz / ok.length) : 0,
    haushalte: proHaushalt.size,
    stammAnteil: ok.length ? vonStamm / ok.length : 0,
    storniert,
    stornoQuote: alle.length ? storniert / alle.length : 0,
  }
}

/** Veränderung gegenüber vorher (0.12 = +12 %), oder null, wenn es vorher nichts gab. */
export const veraenderung = (jetzt: number, vorher: number): number | null => (vorher > 0 ? (jetzt - vorher) / vorher : null)

export interface EimerWerte {
  eimer: string
  umsatz: { abo: number; einzel: number }
  bestellungen: { abo: number; einzel: number }
  stueck: { abo: number; einzel: number }
  haushalte: number
}

/** Verlauf je Eimer, getrennt nach Bestellungen aus einem Abo und einzelnen. */
export function verlauf(alle: VerwalteteBestellung[], eimer: string[], art: Fenster['eimer']): EimerWerte[] {
  const werte = new Map(eimer.map((e) => [e, {
    eimer: e, umsatz: { abo: 0, einzel: 0 }, bestellungen: { abo: 0, einzel: 0 }, stueck: { abo: 0, einzel: 0 }, haushalte: new Set<string>(),
  }]))
  for (const b of alle.filter(gueltig)) {
    const w = werte.get(eimerVon(b.liefertag, art))
    if (!w) continue
    const k = b.abo ? 'abo' : 'einzel'
    w.umsatz[k] = rund(w.umsatz[k] + b.gesamt)
    w.bestellungen[k] += 1
    w.stueck[k] += stueckVon(b)
    w.haushalte.add(haushalt(b))
  }
  return [...werte.values()].map((w) => ({ ...w, haushalte: w.haushalte.size }))
}

export interface ProduktWerte {
  id: string
  name: string
  stueck: number
  umsatz: number
  /** Ø Stück je Liefertag der Spanne. */
  jeLiefertag: number
}

/** Gebäck nach verkauften Stück, meiste zuerst. Der Name ist der zuletzt verkaufte. */
export function produkte(alle: VerwalteteBestellung[], liefertage: number): ProduktWerte[] {
  const m = new Map<string, ProduktWerte & { zuletzt: string }>()
  for (const b of alle.filter(gueltig)) {
    for (const p of b.positionen) {
      const alt = m.get(p.id) ?? { id: p.id, name: p.name, stueck: 0, umsatz: 0, jeLiefertag: 0, zuletzt: '' }
      alt.stueck += p.menge
      alt.umsatz = rund(alt.umsatz + p.preis * p.menge)
      if (b.liefertag >= alt.zuletzt) { alt.name = p.name; alt.zuletzt = b.liefertag }
      m.set(p.id, alt)
    }
  }
  return [...m.values()]
    .map(({ zuletzt: _z, ...p }) => ({ ...p, jeLiefertag: liefertage ? Math.round((p.stueck / liefertage) * 10) / 10 : 0 }))
    .sort((a, b) => b.stueck - a.stueck || a.name.localeCompare(b.name))
}

/** Stück eines Gebäcks je Eimer. */
export function produktVerlauf(alle: VerwalteteBestellung[], id: string, eimer: string[], art: Fenster['eimer']): number[] {
  const m = new Map(eimer.map((e) => [e, 0]))
  for (const b of alle.filter(gueltig)) {
    const e = eimerVon(b.liefertag, art)
    if (!m.has(e)) continue
    m.set(e, m.get(e)! + b.positionen.filter((p) => p.id === id).reduce((n, p) => n + p.menge, 0))
  }
  return eimer.map((e) => m.get(e)!)
}

export interface TagWerte {
  /** 0 = Sonntag … 6 = Samstag */
  wochentag: number
  /** Wie viele dieser Wochentage im Zeitraum Liefertage waren. */
  tage: number
  sackerl: number
  stueck: number
  /** Je Liefertag dieses Wochentags. */
  sackerlSchnitt: number
  stueckSchnitt: number
}

/**
 * Je Wochentag, Montag zuerst. `idNur` zählt nur ein Gebäck (für das Detail eines Gebäcks);
 * Sackerl sind dann die Bestellungen, in denen es vorkommt.
 */
export function wochentage(alle: VerwalteteBestellung[], liefertage: string[], idNur?: string): TagWerte[] {
  const tage = new Map<number, number>()
  for (const t of liefertage) { const w = ausSchluessel(t)!.getDay(); tage.set(w, (tage.get(w) ?? 0) + 1) }
  const summe = new Map<number, { sackerl: number; stueck: number }>()
  for (const b of alle.filter(gueltig)) {
    const w = ausSchluessel(b.liefertag)?.getDay()
    if (w === undefined) continue
    const stueck = idNur ? b.positionen.filter((p) => p.id === idNur).reduce((n, p) => n + p.menge, 0) : stueckVon(b)
    if (idNur && stueck === 0) continue
    const alt = summe.get(w) ?? { sackerl: 0, stueck: 0 }
    summe.set(w, { sackerl: alt.sackerl + 1, stueck: alt.stueck + stueck })
  }
  return [1, 2, 3, 4, 5, 6, 0]
    .filter((w) => tage.has(w) || summe.has(w))
    .map((w) => {
      const n = tage.get(w) ?? 0
      const s = summe.get(w) ?? { sackerl: 0, stueck: 0 }
      return { wochentag: w, tage: n, ...s, sackerlSchnitt: n ? Math.round((s.sackerl / n) * 10) / 10 : 0, stueckSchnitt: n ? Math.round((s.stueck / n) * 10) / 10 : 0 }
    })
}

/** Zählt gültige Bestellungen nach einem Merkmal, häufigstes zuerst. */
export function zaehle(alle: VerwalteteBestellung[], merkmal: (b: VerwalteteBestellung) => string): { name: string; anzahl: number }[] {
  const m = new Map<string, number>()
  for (const b of alle.filter(gueltig)) m.set(merkmal(b), (m.get(merkmal(b)) ?? 0) + 1)
  return [...m.entries()].map(([name, anzahl]) => ({ name, anzahl })).sort((a, b) => b.anzahl - a.anzahl || a.name.localeCompare(b.name, 'de', { numeric: true }))
}

/** Nur die Bestellungen der Haushalte: Ein Hotel mit 300 Semmeln würde jeden Schnitt und jede Auslastung verzerren. */
export const ohneFirmen = (alle: VerwalteteBestellung[]) => alle.filter((b) => !b.firma)

export interface FirmenWerte { id: string; name: string; bestellungen: number; stueck: number; umsatz: number }

/** Je Firma, was geliefert wurde und auf die Rechnung kommt; höchster Umsatz zuerst. Der Name ist der zuletzt verwendete. */
export function jeFirma(alle: VerwalteteBestellung[]): FirmenWerte[] {
  const m = new Map<string, FirmenWerte & { zuletzt: string }>()
  for (const b of alle.filter(gueltig)) {
    if (!b.firma) continue
    const w = m.get(b.firma.id) ?? { id: b.firma.id, name: b.firma.name, bestellungen: 0, stueck: 0, umsatz: 0, zuletzt: '' }
    w.bestellungen += 1
    w.stueck += stueckVon(b)
    w.umsatz = rund(w.umsatz + b.gesamt)
    if (b.liefertag >= w.zuletzt) { w.name = b.firma.name; w.zuletzt = b.liefertag }
    m.set(b.firma.id, w)
  }
  return [...m.values()].map(({ zuletzt: _z, ...w }) => w).sort((a, b) => b.umsatz - a.umsatz || a.name.localeCompare(b.name))
}

export interface PlanTag {
  tag: string
  geschlossen: boolean
  /** Kein Liefertag des Zettels, aber Firmen werden beliefert. */
  nurFirmen: boolean
  /** Schon bestellt, ohne Stornos und ohne Firmen: Nur die Haushalte zählen gegen die Plätze. */
  sackerl: number
  stueck: number
  /** Noch aus laufenden Abos zu erwarten, deren Bestellung für den Tag noch nicht angelegt ist. */
  ausAbos: { sackerl: number; stueck: number }
  firmen: { bestellungen: number; stueck: number }
  kapazitaet: number
  /** Stück je Gebäck für die Backstube: bestellt (auch von Firmen) und aus Abos erwartet zusammen. */
  gebaeck: { id: string; name: string; menge: number }[]
}

/**
 * Abos, die an einem Liefertag noch etwas bringen.
 * Ein Abo zählt für einen Tag, wenn sein Wochentag passt, es an dem Tag nicht pausiert ist,
 * für diesen Tag noch keine Bestellung aus ihm existiert und es den Tag nicht schon erledigt hat
 * (ausgefallen oder übersprungen: dann gibt es keine Bestellung, aber `letzterTag` steht dahinter). Ob dann genug da ist, entscheidet erst
 * die regelmäßige Function – die Vorschau ist eine Obergrenze.
 */
export function erwarteteAbos(d: Date, e: Pick<Einstellungen, 'liefertage' | 'geschlossen'>, bestellungen: VerwalteteBestellung[], abos: VerwaltetesAbo[]): VerwaltetesAbo[] {
  if (!istLiefertag(d, e)) return []
  const tag = tagSchluessel(d)
  const mitBestellung = new Set(bestellungen.filter((b) => b.liefertag === tag && b.aboId).map((b) => b.aboId))
  return abos.filter((a) => a.wochentag === d.getDay() && !mitBestellung.has(a.id) && a.letzterTag < tag
    && (a.status === 'aktiv' || (a.status === 'pausiert' && !!a.pausiertBis && a.pausiertBis < tag)))
}

/** Die nächsten Liefertage zum Planen: was schon bestellt ist und was die Abos noch bringen. */
export function planung(heute: Date, e: Einstellungen, bestellungen: VerwalteteBestellung[], abos: VerwaltetesAbo[], anzahl = 5): PlanTag[] {
  const firmenTage = new Set(bestellungen.filter((b) => b.firma && gueltig(b)).map((b) => b.liefertag))
  const tage: Date[] = []
  for (let i = 0; i <= 62 && tage.length < anzahl; i++) {
    const d = plusTage(new Date(heute.getFullYear(), heute.getMonth(), heute.getDate()), i)
    if (e.liefertage.includes(d.getDay() as Einstellungen['liefertage'][number]) || firmenTage.has(tagSchluessel(d))) tage.push(d)
  }
  return tage.map((d) => {
    const tag = tagSchluessel(d)
    const geschlossen = istGeschlossen(d, e)
    const nurFirmen = !e.liefertage.includes(d.getDay() as Einstellungen['liefertage'][number])
    const amTag = bestellungen.filter((b) => b.liefertag === tag && gueltig(b))
    const haushalte = ohneFirmen(amTag)
    const firmen = amTag.filter((b) => b.firma)
    const offen = erwarteteAbos(d, e, bestellungen, abos)
    const gebaeck = new Map<string, { id: string; name: string; menge: number }>()
    const dazu = (p: { id: string; name: string; menge: number }) => {
      const alt = gebaeck.get(p.id)
      gebaeck.set(p.id, { id: p.id, name: alt?.name ?? p.name, menge: (alt?.menge ?? 0) + p.menge })
    }
    amTag.forEach((b) => b.positionen.forEach(dazu))
    offen.forEach((a) => a.positionen.forEach(dazu))
    return {
      tag, geschlossen, nurFirmen,
      sackerl: haushalte.length,
      stueck: haushalte.reduce((n, b) => n + stueckVon(b), 0),
      firmen: { bestellungen: firmen.length, stueck: firmen.reduce((n, b) => n + stueckVon(b), 0) },
      ausAbos: { sackerl: offen.length, stueck: offen.reduce((n, a) => n + a.positionen.reduce((m, p) => m + p.menge, 0), 0) },
      kapazitaet: e.kapazitaet,
      gebaeck: [...gebaeck.values()].sort((a, b) => b.menge - a.menge),
    }
  })
}
