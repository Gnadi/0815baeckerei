import type { DocumentData, Firestore, Query, QuerySnapshot, Transaction } from 'firebase-admin/firestore'
import { bereinigeProdukt } from '../../src/shared/bereinigen'
import type { BestellStatus } from '../../src/shared/bestellung'
import { MAX_PRODUKTE } from '../../src/shared/pruefen'
import { lieferName, type FirmenDaten, type FirmenOrt } from '../../src/shared/firma'
import { darf, mitgliedschaftAus } from '../../src/shared/rechte'
import { tagSchluessel, wandText } from '../../src/shared/zeit'
import { BAECKEREIEN, istBaeckereiId } from './anlegen'
import { seitenKontext, type SeitenKontext, type Umgebung } from './bestellung'
import { hash } from './schluessel'

// Was das Bestellblatt (firmen.ts) und die Dauerbestellung (dauer.ts) gemeinsam haben: wer eine Firma verwalten
// darf, und wie ihre Bestellung aussieht. Beide schreiben dasselbe Dokument, also steht sein Aufbau nur hier.

export const FIRMEN = 'firmen'

export const firmenLink = (u: Umgebung, slug: string, id: string, token: string) => `${u.url(slug)}/b2b/${id}?k=${token}`
export const anrede = (f: Pick<FirmenDaten, 'name' | 'ansprechperson'>) => f.ansprechperson || f.name

/** Je Firma, Ort und Liefertag genau eine Bestellung: Die feste ID macht doppelte unmöglich. */
export const firmenBestellId = (firmaId: string, ort: string, tag: string) => hash(`firma:${firmaId}:${ort}:${tag}`).slice(0, 20)

/** Die Bäckerei, wenn `uid` dort Firmen verwalten darf, sonst null. */
export async function darfFirmen(tx: Transaction, db: Firestore, baeckereiId: unknown, uid: string): Promise<DocumentData | null> {
  if (!istBaeckereiId(baeckereiId)) return null
  const b = (await tx.get(db.collection(BAECKEREIEN).doc(baeckereiId))).data()
  return b && !b.geloescht && darf(mitgliedschaftAus(b, uid), 'firmen') ? b : null
}

/** Was nur Firmen bestellen können. Es steht nicht in `baeckereiSeiten/`, also lesen wir es aus dem Sortiment. */
export const nurFuerFirmen = (db: Firestore, baeckereiId: string): Query =>
  db.collection(BAECKEREIEN).doc(baeckereiId).collection('produkte').where('nurFirmen', '==', true).limit(MAX_PRODUKTE)

/**
 * Wie `seitenKontext`, dazu das Gebäck nur für Firmen, nach dem vom Zettel. Nur für Bestellungen von Firmen: Alles
 * für Haushalte nimmt `seitenKontext` und kennt dieses Gebäck gar nicht. Ob eine Firma es bekommt, entscheidet ihre
 * Preisliste – wie bei allem anderen.
 */
export function firmenKontext(baeckereiId: string, seite: DocumentData | undefined, baeckerei: DocumentData | undefined, eigenes: QuerySnapshot): SeitenKontext | null {
  const k = seitenKontext(baeckereiId, seite, baeckerei)
  if (!k) return null
  const produkte = new Map(k.produkte)
  const sortiert = eigenes.docs.map((d) => ({ id: d.id, daten: d.data() })).sort((a, b) => (a.daten.reihenfolge ?? 0) - (b.daten.reihenfolge ?? 0))
  for (const { id, daten } of sortiert) {
    const p = daten.aktiv !== false ? bereinigeProdukt(id, daten) : null
    if (p) produkte.set(id, p)
  }
  return { ...k, produkte }
}

/**
 * Alles an einer Firmenbestellung, was aus Firma, Ort, Tag und Positionen folgt. Nummer und Zeitpunkte kommen vom
 * Aufrufer: Beim Ändern bleiben sie, wie sie waren.
 */
export function firmenBestellung(
  k: SeitenKontext, firmaId: string, f: FirmenDaten, ort: FirmenOrt, tag: Date, schluss: Date,
  was: { positionen: { id: string; name: string; preis: number; menge: number }[]; hinweis: string; ausDauer: boolean },
) {
  const gesamt = Math.round(was.positionen.reduce((s, p) => s + p.preis * p.menge, 0) * 100) / 100
  return {
    baeckereiId: k.baeckereiId, baeckereiName: k.name, slug: k.slug,
    firmaId, firmaName: f.name, firmaOrt: ort.id, firmaOrtName: ort.name,
    liefertag: tagSchluessel(tag), bestellschluss: wandText(schluss), status: 'neu' as BestellStatus,
    // Geliefert wird an Firmen ohne Zustellgebühr: Was die Fahrt kostet, steckt im vereinbarten Preis.
    positionen: was.positionen, zwischensumme: gesamt, lieferung: 0, gesamt,
    kunde: { name: lieferName(f.name, ort.name), email: f.email, telefon: f.telefon },
    adresse: { strasse: ort.strasse, hausnummer: ort.hausnummer, stock: ort.stock, plz: ort.plz },
    // Der feste Hinweis des Orts steht voran: Er gilt immer, der andere nur heute.
    lieferhinweis: ort.hinweis, hinweis: was.hinweis,
    zeit: ort.zeit, zahlung: 'rechnung' as const,
    abo: false, aboId: null, ausAbo: false,
    // Aus der Dauerbestellung und seither von niemandem angefasst: Nur solche passt dauer.ts später noch an.
    ausDauer: was.ausDauer,
    // Keine Erinnerung am Vorabend: Die ist fürs Frühstück zu Hause gedacht.
    erinnern: false, erinnert: true,
    ausserhalbGebiet: false, kontakt: k.kontakt, marke: k.marke, sprache: f.sprache,
    // Kein eigener Link: Geändert wird über den Link der Firma.
    zugangHash: null, eingetragenVon: null, storniertVon: null,
  }
}
