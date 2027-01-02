import type { DocumentData, Firestore } from 'firebase-admin/firestore'
import { bereinigeEinstellungen, bereinigeKontakt, bereinigeProdukt } from '../../src/shared/bereinigen'
import { lesbar } from '../../src/shared/farbe'
import { bereinigeKanaele } from '../../src/shared/kanaele'
import { MAX_PRODUKTE } from '../../src/shared/pruefen'
import type { Produkt } from '../../src/shared/typen'
import { BAECKEREIEN } from './anlegen'

export const SEITEN = 'baeckereiSeiten'

// Nur diese Felder einer Bäckerei sind öffentlich. Mitglieder, Inhaber:in und alles, was
// später dazukommt, bleiben drinnen, bis es hier ausdrücklich steht.
const TEXTE = ['name', 'ort', 'slug', 'sprache', 'gruss', 'unterschrift', 'ueberUns'] as const

const auswahl = (d: DocumentData, felder: readonly string[]) =>
  Object.fromEntries(felder.filter((f) => typeof d[f] === 'string').map((f) => [f, d[f]]))

/**
 * Die öffentliche Seite aus Bäckerei und Sortiment. Einstellungen und Produkte gehen durch
 * dieselbe Bereinigung wie im Browser: Die Regeln prüfen Typen und Grenzen, aber nicht jedes
 * Element einer Liste – was dort durchrutscht, wird hier gültig gemacht oder weggelassen.
 */
/** Macht aus einem Storage-Pfad die öffentliche URL; ohne sie (Tests) gibt es kein Logo. */
export type LogoUrl = (pfad: string) => string | null

export function seiteAus(baeckerei: DocumentData, produkte: { id: string; daten: DocumentData }[], logoUrl: LogoUrl = () => null) {
  const logo = baeckerei.auftritt?.logo
  const symbol = baeckerei.auftritt?.symbol
  return {
    ...auswahl(baeckerei, TEXTE),
    einstellungen: bereinigeEinstellungen(baeckerei.einstellungen),
    kontakt: bereinigeKontakt(baeckerei.kontakt),
    // Auch hier noch einmal prüfen: Ein Link auf dem öffentlichen Zettel kommt nie ungeprüft aus dem Browser.
    kanaele: bereinigeKanaele(baeckerei.kanaele),
    logoUrl: typeof logo === 'string' && logo ? logoUrl(logo) : null,
    symbolUrl: typeof symbol === 'string' && symbol ? logoUrl(symbol) : null,
    farbe: lesbar(baeckerei.auftritt?.farbe),
    produkte: produkte
      // Was nur Firmen bestellen können, geht niemanden sonst etwas an; sie bekommen es über firmenKontext.
      .filter((p) => p.daten.aktiv !== false && p.daten.nurFirmen !== true)
      .map((p) => bereinigeProdukt(p.id, p.daten))
      .filter((p): p is Produkt => p !== null)
      .slice(0, MAX_PRODUKTE),
  }
}

/**
 * Ein Logo nur aus dem eigenen Ordner. firestore.rules lässt keinen anderen Pfad zu; geprüft wird hier trotzdem,
 * damit auf dem Zettel einer Bäckerei nie das Bild einer anderen steht – auch nicht nach einem Fehler in den Regeln.
 */
export function nurEigenesLogo(id: string, logoUrl?: LogoUrl): LogoUrl | undefined {
  if (!logoUrl) return undefined
  const eigen = /^logos\/([A-Za-z0-9_-]{1,128})\/[A-Za-z0-9_-]{1,40}[.](webp|png|jpg)$/
  return (pfad) => (eigen.exec(pfad)?.[1] === id ? logoUrl(pfad) : null)
}

/**
 * Bringt `baeckereiSeiten/{id}` auf den Stand der Bäckerei. Trigger werden wiederholt und
 * nicht in Reihenfolge zugestellt; deshalb wird nichts aus dem Ereignis übernommen, sondern
 * alles in der Transaktion frisch gelesen. Ein veraltetes Ereignis schreibt so nie einen
 * alten Stand, und eine gelöschte Bäckerei verliert auch ihre Seite.
 */
/** Vergleicht zwei Dokumente unabhängig von der Reihenfolge der Felder (Firestore liefert sie sortiert). */
function gleicheDaten(a: unknown, b: unknown): boolean {
  const ordne = (x: unknown): unknown => (Array.isArray(x) ? x.map(ordne)
    : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined).sort(([p], [q]) => p.localeCompare(q)).map(([k, v]) => [k, ordne(v)]))
    : x)
  return JSON.stringify(ordne(a)) === JSON.stringify(ordne(b))
}

export async function spiegeleSeite(db: Firestore, id: string, logoUrl?: LogoUrl): Promise<'gespiegelt' | 'entfernt' | 'unveraendert'> {
  const quelle = db.collection(BAECKEREIEN).doc(id)
  const ziel = db.collection(SEITEN).doc(id)
  return db.runTransaction(async (tx) => {
    const baeckerei = await tx.get(quelle)
    // Eine Bäckerei, die gerade gelöscht wird (loeschen.ts), verliert ihre Seite schon jetzt.
    if (!baeckerei.exists || baeckerei.data()?.geloescht === true) {
      tx.delete(ziel)
      return 'entfernt'
    }
    // Höchstens so viele, wie die Verwaltung anlegen lässt: Die Regeln können die Anzahl der Dokumente
    // nicht begrenzen, und ohne Limit läse jedes Schreiben alle – mit vielen Tausend wird das teuer.
    const [produkte, alt] = await Promise.all([
      tx.get(quelle.collection('produkte').orderBy('reihenfolge').limit(MAX_PRODUKTE)),
      tx.get(ziel),
    ])
    const seite = seiteAus(baeckerei.data() ?? {}, produkte.docs.map((d) => ({ id: d.id, daten: d.data() })), nurEigenesLogo(id, logoUrl))
    // Sammelaktionen (60 Produkte auf einmal) lösen 60 Trigger aus, die fast alle dieselbe Seite bauen. Nur
    // schreiben, wenn sich etwas ändert: Das spart Schreibvorgänge und Konflikte auf demselben Dokument.
    if (alt.exists && gleicheDaten(alt.data(), seite)) return 'unveraendert'
    tx.set(ziel, seite)
    return 'gespiegelt'
  })
}
