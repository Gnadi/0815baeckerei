import { doc, firestore, getDoc, updateDoc } from '../config/firestore'
import { bereinigeEinstellungen, bereinigeKontakt } from '../shared/bereinigen'
import { bereinigeKanaele, pruefeKanalLink, KANAELE_LINKS, type Kanaele } from '../shared/kanaele'
import { kontoBaeckereien, mitgliedschaftAus } from '../shared/rechte'
import { istSlug } from '../shared/subdomain'
import { wechselImJahr } from '../shared/adresse'
import { LEERER_KONTAKT, type Kontakt, type NeueBaeckerei } from '../shared/neueBaeckerei'
import type { BaeckereiSeite } from '../shared/typen'
import { bereinigeTouren, type Tour } from '../lib/touren'
import { pruefeSeite } from './pruefeSeite'
import type { Benachrichtigung } from '../shared/bestellung'
import { pruefeBenachrichtigung, pruefeStammdaten, type Auftritt, type Stammdaten, type VerwalteteBaeckerei } from './pruefeBaeckerei'

/**
 * Die öffentliche Seite einer Bäckerei zu ihrer Adresse. Zwei Einzelabrufe, keine Liste:
 * `subdomains/{slug}` nennt die Bäckerei, `baeckereiSeiten/{id}` ist ihr öffentlicher Teil.
 * Die Regeln erlauben beides nur per ID, damit niemand alle Bäckereien auflisten kann.
 *
 * @returns null, wenn es die Adresse oder die Seite nicht gibt
 */
export function ladeBaeckereiSeite(slug: string): Promise<BaeckereiSeite | null> {
  // Zettel, Rahmen (Logo, Farbe) und Unterseiten brauchen dieselbe Seite; eine halbe Minute
  // reicht, damit sie nur einmal geholt wird, und ist kurz genug für Änderungen der Bäckerei.
  const alt = seitenCache.get(slug)
  if (alt && Date.now() - alt.zeit < 30_000) return alt.seite
  const seite = holeBaeckereiSeite(slug)
  seitenCache.set(slug, { zeit: Date.now(), seite })
  seite.catch(() => seitenCache.delete(slug))
  return seite
}

const seitenCache = new Map<string, { zeit: number; seite: Promise<BaeckereiSeite | null> }>()

async function holeBaeckereiSeite(slug: string): Promise<BaeckereiSeite | null> {
  const id = await baeckereiIdZu(slug)
  if (!id) return null
  const seite = await getDoc(doc(firestore(), 'baeckereiSeiten', id))
  if (!seite.exists()) return null
  return pruefeSeite(id, slug, seite.data())
}

type Adresse = { baeckereiId: string | null; weiterleitung: string | null }

/** `subdomains/{slug}`: zu welcher Bäckerei, und ob die Adresse nach einem Wechsel weiterleitet. */
function adresse(slug: string): Promise<Adresse> {
  const alt = adressCache.get(slug)
  if (alt) return alt
  const neu = getDoc(doc(firestore(), 'subdomains', slug)).then((a): Adresse => {
    const d = a.exists() ? a.data() : {}
    return {
      baeckereiId: typeof d.baeckereiId === 'string' ? d.baeckereiId : null,
      weiterleitung: typeof d.weiterleitung === 'string' && istSlug(d.weiterleitung) ? d.weiterleitung : null,
    }
  })
  adressCache.set(slug, neu)
  neu.catch(() => adressCache.delete(slug))
  return neu
}
const adressCache = new Map<string, Promise<Adresse>>()

const baeckereiIdZu = async (slug: string) => (await adresse(slug)).baeckereiId

/** Die neue Adresse, wenn diese nur noch weiterleitet, sonst null. */
export const weiterleitungVon = async (slug: string) => (await adresse(slug)).weiterleitung

/** Nur ein Hinweis fürs Formular – vergeben wird die Adresse von der Function. */
export async function adresseFrei(slug: string): Promise<boolean> {
  return !(await getDoc(doc(firestore(), 'subdomains', slug))).exists()
}

/**
 * Wie adresseFrei, aber aus Sicht einer Bäckerei: Eine eigene frühere Adresse, die noch
 * weiterleitet, kann sie zurückholen.
 */
export async function adresseFuer(slug: string, baeckereiId: string): Promise<'frei' | 'vergeben' | 'eigene'> {
  const a = await getDoc(doc(firestore(), 'subdomains', slug))
  if (!a.exists()) return 'frei'
  return a.data().baeckereiId === baeckereiId && typeof a.data().weiterleitung === 'string' ? 'eigene' : 'vergeben'
}

/** Neue Adresse über die Function adresseAendern (nur Inhaber:innen). */
export async function aendereAdresse(baeckereiId: string, slug: string): Promise<string> {
  const { firebaseFunctions, httpsCallable } = await import('../config/functions')
  const aendern = httpsCallable<{ baeckereiId: string; slug: string }, { slug: string }>(firebaseFunctions(), 'adresseAendern')
  return (await aendern({ baeckereiId, slug })).data.slug
}

/** Die Bäckerei, die das angemeldete Konto gegründet hat (Inhaber:in), oder null. */
export async function eigeneBaeckerei(uid: string): Promise<{ baeckereiId: string; slug: string } | null> {
  const konto = await getDoc(doc(firestore(), 'konten', uid))
  const eigene = Object.entries(kontoBaeckereien(konto.exists() ? konto.data() : null)).find(([, b]) => b.rolle === 'inhaber')
  return eigene ? { baeckereiId: eigene[0], slug: eigene[1].slug } : null
}

/** `zustimmung`: die Fassung der Rechtstexte, der zugestimmt wurde (RECHTSTEXTE_VERSION). */
export async function baeckereiAnlegen(eingabe: NeueBaeckerei, zustimmung: string): Promise<{ slug: string }> {
  const { firebaseFunctions, httpsCallable } = await import('../config/functions')
  const anlegen = httpsCallable<NeueBaeckerei & { zustimmung: string }, { baeckereiId: string; slug: string }>(firebaseFunctions(), 'baeckereiAnlegen')
  const { data } = await anlegen({ ...eingabe, zustimmung })
  return { slug: data.slug }
}

export type VerwaltungsStand = { art: 'da'; baeckerei: VerwalteteBaeckerei } | { art: 'fremd' } | { art: 'fehlt' }

/**
 * Die Bäckerei zur Adresse, für ihre Verwaltung. Ob das Konto dazugehört, entscheiden die
 * Regeln: Fremde bekommen „permission-denied“ und sehen „gehört nicht zu dieser Bäckerei“.
 */
export async function ladeVerwaltung(slug: string, uid: string): Promise<VerwaltungsStand> {
  const id = await baeckereiIdZu(slug)
  if (!id) return { art: 'fehlt' }
  try {
    const b = await getDoc(doc(firestore(), 'baeckereien', id))
    if (!b.exists()) return { art: 'fehlt' }
    const d = b.data()
    const seite = await getDoc(doc(firestore(), 'baeckereiSeiten', id))
    const produkte = seite.exists() && Array.isArray(seite.data().produkte) ? seite.data().produkte.length : 0
    const mitgliedschaft = mitgliedschaftAus(d, uid)
    if (!mitgliedschaft) return { art: 'fremd' }
    return { art: 'da', baeckerei: { id, slug, stammdaten: pruefeStammdaten(d), einstellungen: bereinigeEinstellungen(d.einstellungen), benachrichtigung: pruefeBenachrichtigung(d.benachrichtigung), kontakt: bereinigeKontakt(d.kontakt) ?? LEERER_KONTAKT, auftritt: auftrittAus(d.auftritt), kanaele: bereinigeKanaele(d.kanaele), touren: bereinigeTouren(d.touren), routeBerechnen: d.routeBerechnen !== false, adressWechsel: wechselImJahr(d.adressWechsel, new Date()).length, mitgliedschaft, produktAnzahl: produkte } }
  } catch (fehler) {
    if ((fehler as { code?: string }).code === 'permission-denied') return { art: 'fremd' }
    throw fehler
  }
}

export async function speichereStammdaten(id: string, s: Stammdaten): Promise<void> {
  await updateDoc(doc(firestore(), 'baeckereien', id), { ...s })
}

export async function speichereBenachrichtigung(id: string, b: Benachrichtigung): Promise<void> {
  await updateDoc(doc(firestore(), 'baeckereien', id), { benachrichtigung: { email: b.email.trim(), bestellungen: b.bestellungen } })
}

export async function speichereKontakt(id: string, k: Kontakt): Promise<void> {
  const sauber = Object.fromEntries(Object.entries(k).map(([f, v]) => [f, v.trim()])) as Kontakt
  await updateDoc(doc(firestore(), 'baeckereien', id), { kontakt: sauber })
}

/** Speichert die Touren so, wie sie beim Laden gelesen würden, und gibt diesen Stand zurück. */
export async function speichereTouren(id: string, touren: Tour[]): Promise<Tour[]> {
  const sauber = bereinigeTouren(touren)
  await updateDoc(doc(firestore(), 'baeckereien', id), { touren: sauber })
  return sauber
}

export async function speichereRouteBerechnen(id: string, routeBerechnen: boolean): Promise<void> {
  await updateDoc(doc(firestore(), 'baeckereien', id), { routeBerechnen })
}

/**
 * Speichert die eigenen Kanäle. Ein Link, der nicht zu seinem Kanal passt, wirft den Namen des Kanals
 * als Fehler, statt still weggelassen zu werden – sonst glaubt die Bäckerei, er sei gespeichert.
 */
export async function speichereKanaele(id: string, k: Kanaele): Promise<Kanaele> {
  const sauber = {} as Kanaele
  for (const kanal of KANAELE_LINKS) {
    const l = pruefeKanalLink(kanal, k[kanal])
    if (l === null) throw new Error(`kanal-${kanal}`)
    sauber[kanal] = l
  }
  await updateDoc(doc(firestore(), 'baeckereien', id), { kanaele: sauber })
  return sauber
}

function auftrittAus(roh: unknown): Auftritt {
  const a = (typeof roh === 'object' && roh !== null ? roh : {}) as Record<string, unknown>
  return {
    logo: typeof a.logo === 'string' ? a.logo : null,
    farbe: typeof a.farbe === 'string' && /^#[0-9a-fA-F]{6}$/.test(a.farbe) ? a.farbe : null,
    symbol: typeof a.symbol === 'string' ? a.symbol : null,
  }
}
