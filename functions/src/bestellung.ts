import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import type { DocumentData, Firestore } from 'firebase-admin/firestore'
import { pruefeBestellEingabe, imGebiet, type BestellAblehnung, type BestellAnsicht, type BestellStatus } from '../../src/shared/bestellung'
import { bereinigeEinstellungen, bereinigeProdukt } from '../../src/shared/bereinigen'
import { datumKurz, locale, uhr } from '../../src/shared/format'
import { bestellschluss, gleicherTag, naechsteLiefertage } from '../../src/shared/liefertage'
import { bestellnummer, summen } from '../../src/shared/preise'
import type { Produkt } from '../../src/shared/typen'
import { ausSchluessel, tagSchluessel, wandzeit } from '../../src/shared/zeit'
import { BAECKEREIEN, SUBDOMAINS } from './anlegen'
import { bestaetigungsMail, MAIL, stornoMail } from './mail'
import { SEITEN } from './spiegel'

// Bestellungen kommen ohne Konto. Deshalb prüft der Server alles selbst – gegen die
// veröffentlichte Seite der Bäckerei, also genau das, was die Kundschaft gesehen hat – und
// zählt die Belegung in derselben Transaktion. Wie anlegen.ts: Firestore kommt als Parameter.

export const BESTELLUNGEN = 'bestellungen'
export const BELEGUNG = 'belegung'

/** Ein Dokument pro Bäckerei und Liefertag: wie viele Sackerl und wie viel Stück vergeben sind. */
export const belegungsId = (baeckereiId: string, tag: string) => `${baeckereiId}_${tag}`

/** Mehr offene Bestellungen pro E-Mail, Bäckerei und Liefertag sind eher Unfug als Hunger. */
export const MAX_BESTELLUNGEN_PRO_EMAIL = 3

export const hash = (token: string) => createHash('sha256').update(token).digest('hex')

function gleich(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** "2026-11-28T18:00" – Wanduhr als Text, damit Vergleiche nicht von der Zeitzone abhängen. */
const wandText = (d: Date) => `${tagSchluessel(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

export interface BestellOptionen {
  jetzt?: Date
  /** Basis-URL einer Bäckerei, z. B. https://kornblume.semmelpost.at */
  url: (slug: string) => string
  token?: () => string
}

export type BestellErgebnis =
  | { ok: true; id: string; nummer: string; token: string }
  | { ok: false; grund: BestellAblehnung; produkte?: string[] }

export async function bestelle(db: Firestore, roh: unknown, opt: BestellOptionen): Promise<BestellErgebnis> {
  const geprueft = pruefeBestellEingabe(roh)
  if (!geprueft.ok) return geprueft
  const { slug, korb, daten, sprache } = geprueft.wert
  const tag = ausSchluessel(geprueft.wert.liefertag)
  if (!tag) return { ok: false, grund: 'tag-nicht-bestellbar' }
  const tagText = tagSchluessel(tag)
  const jetzt = wandzeit(opt.jetzt ?? new Date())
  const token = (opt.token ?? (() => randomBytes(24).toString('base64url')))()
  const email = daten.email.toLowerCase()

  return db.runTransaction(async (tx): Promise<BestellErgebnis> => {
    const adresse = await tx.get(db.collection(SUBDOMAINS).doc(slug))
    const baeckereiId = adresse.exists ? adresse.data()?.baeckereiId : null
    if (typeof baeckereiId !== 'string') return { ok: false, grund: 'baeckerei-fehlt' }
    const seiteDok = await tx.get(db.collection(SEITEN).doc(baeckereiId))
    if (!seiteDok.exists) return { ok: false, grund: 'baeckerei-fehlt' }
    const seite = seiteDok.data() ?? {}
    const e = bereinigeEinstellungen(seite.einstellungen)
    const produkte = new Map(
      (Array.isArray(seite.produkte) ? seite.produkte : [])
        .map((p: DocumentData) => bereinigeProdukt(String(p?.id ?? ''), p))
        .filter((p: Produkt | null): p is Produkt => p !== null)
        .map((p: Produkt) => [p.id, p]),
    )

    const belegungRef = db.collection(BELEGUNG).doc(belegungsId(baeckereiId, tagText))
    const [belegungDok, gleicheEmail] = await Promise.all([
      tx.get(belegungRef),
      tx.get(db.collection(BESTELLUNGEN).where('baeckereiId', '==', baeckereiId).where('liefertag', '==', tagText).where('kunde.email', '==', email)),
    ])

    if (!naechsteLiefertage(jetzt, e).some((t) => gleicherTag(t, tag))) return { ok: false, grund: 'tag-nicht-bestellbar' }
    if (!e.zeitfenster.includes(daten.zeit)) return { ok: false, grund: 'zeit-ungueltig' }
    if (daten.zahlung === 'karte' && !e.kartenzahlung) return { ok: false, grund: 'zahlung-ungueltig' }
    const fehlend = Object.keys(korb).filter((id) => !produkte.has(id))
    if (fehlend.length) return { ok: false, grund: 'produkt-fehlt', produkte: fehlend }

    const beleg = belegungDok.data() ?? {}
    const bisher = typeof beleg.bestellungen === 'number' ? beleg.bestellungen : 0
    const stueck: Record<string, number> = typeof beleg.stueck === 'object' && beleg.stueck ? { ...beleg.stueck } : {}
    if (bisher >= e.kapazitaet) return { ok: false, grund: 'voll' }
    const zuWenig = Object.entries(korb).filter(([id, n]) => (stueck[id] ?? 0) + n > produkte.get(id)!.kontingent).map(([id]) => id)
    if (zuWenig.length) return { ok: false, grund: 'zu-wenig', produkte: zuWenig }
    if (gleicheEmail.docs.filter((d) => d.data().status !== 'storniert').length >= MAX_BESTELLUNGEN_PRO_EMAIL) {
      return { ok: false, grund: 'zu-viele-bestellungen' }
    }

    const liste = [...produkte.values()]
    const s = summen(korb, liste, e)
    for (const [id, n] of Object.entries(korb)) stueck[id] = (stueck[id] ?? 0) + n
    const schluss = bestellschluss(tag, e)
    const ref = db.collection(BESTELLUNGEN).doc()
    const nummer = bestellnummer()
    const name = typeof seite.name === 'string' ? seite.name : slug
    const bestellung = {
      baeckereiId,
      baeckereiName: name,
      slug,
      liefertag: tagText,
      bestellschluss: wandText(schluss),
      nummer,
      status: 'neu' as BestellStatus,
      positionen: Object.entries(korb).map(([id, menge]) => {
        const p = produkte.get(id)!
        return { id, name: p.name, preis: p.preis, menge }
      }),
      zwischensumme: s.zwischensumme,
      lieferung: s.lieferung,
      gesamt: s.gesamt,
      kunde: { name: daten.name, email, telefon: daten.telefon },
      adresse: { strasse: daten.strasse, hausnummer: daten.hausnummer, stock: daten.stock, plz: daten.plz },
      hinweis: daten.hinweis,
      zeit: daten.zeit,
      zahlung: daten.zahlung,
      abo: daten.abo,
      ausserhalbGebiet: !imGebiet(daten, e.liefergebiet),
      sprache,
      zugangHash: hash(token),
      erstelltAm: opt.jetzt ?? new Date(),
    }
    const loc = locale(sprache)
    tx.set(ref, bestellung)
    tx.set(belegungRef, { baeckereiId, liefertag: tagText, bestellungen: bisher + 1, stueck })
    tx.set(db.collection(MAIL).doc(), bestaetigungsMail(
      { ...bestellung, liefertag: tag },
      `${opt.url(slug)}/bestellung/${ref.id}?k=${token}`,
      `${datumKurz(schluss, loc)} ${uhr(schluss, loc)}`,
    ))
    return { ok: true, id: ref.id, nummer, token }
  })
}

function stornierbar(d: DocumentData, jetzt: Date): boolean {
  return d.status === 'neu' && wandText(wandzeit(jetzt)) < String(d.bestellschluss)
}

export async function sieheBestellung(db: Firestore, id: unknown, token: unknown, jetzt = new Date()): Promise<BestellAnsicht | null> {
  if (typeof id !== 'string' || typeof token !== 'string' || !id || id.length > 100 || token.length > 200) return null
  const dok = await db.collection(BESTELLUNGEN).doc(id).get()
  const d = dok.data()
  if (!d || typeof d.zugangHash !== 'string' || !gleich(d.zugangHash, hash(token))) return null
  return {
    nummer: d.nummer, baeckereiName: d.baeckereiName, liefertag: d.liefertag, zeit: d.zeit, status: d.status,
    positionen: d.positionen, zwischensumme: d.zwischensumme, lieferung: d.lieferung, gesamt: d.gesamt,
    zahlung: d.zahlung, name: d.kunde?.name ?? '', adresse: d.adresse, hinweis: d.hinweis ?? '',
    bestellschluss: d.bestellschluss, stornierbar: stornierbar(d, jetzt),
  }
}

export type StornoErgebnis = { ok: true } | { ok: false; grund: 'nicht-gefunden' | 'zu-spaet' | 'schon-geliefert' }

/**
 * Storniert eine Bestellung und gibt ihre Plätze frei. Die Kundschaft (mit dem Schlüssel aus
 * der E-Mail) nur bis zum Bestellschluss und solange nichts gepackt ist; die Bäckerei (ein
 * Mitglied, per `uid`) bis zur Lieferung. Zweimal stornieren ist kein Fehler.
 */
export async function storniere(db: Firestore, id: unknown, wer: { token?: unknown; uid?: string }, jetzt = new Date()): Promise<StornoErgebnis> {
  if (typeof id !== 'string' || !id || id.length > 100) return { ok: false, grund: 'nicht-gefunden' }
  const ref = db.collection(BESTELLUNGEN).doc(id)
  return db.runTransaction(async (tx): Promise<StornoErgebnis> => {
    const dok = await tx.get(ref)
    const d = dok.data()
    if (!d) return { ok: false, grund: 'nicht-gefunden' }

    let von: 'kunde' | 'baeckerei'
    if (typeof wer.token === 'string' && wer.token.length <= 200 && gleich(String(d.zugangHash), hash(wer.token))) {
      von = 'kunde'
    } else if (wer.uid) {
      const b = await tx.get(db.collection(BAECKEREIEN).doc(String(d.baeckereiId)))
      if (!b.data()?.mitglieder?.[wer.uid]) return { ok: false, grund: 'nicht-gefunden' }
      von = 'baeckerei'
    } else {
      return { ok: false, grund: 'nicht-gefunden' }
    }

    if (d.status === 'storniert') return { ok: true }
    if (d.status === 'geliefert') return { ok: false, grund: 'schon-geliefert' }
    if (von === 'kunde' && !stornierbar(d, jetzt)) return { ok: false, grund: 'zu-spaet' }

    const belegungRef = db.collection(BELEGUNG).doc(belegungsId(String(d.baeckereiId), String(d.liefertag)))
    const beleg = (await tx.get(belegungRef)).data()
    if (beleg) {
      const stueck: Record<string, number> = { ...(beleg.stueck ?? {}) }
      for (const p of d.positionen as { id: string; menge: number }[]) stueck[p.id] = Math.max(0, (stueck[p.id] ?? 0) - p.menge)
      tx.set(belegungRef, { ...beleg, bestellungen: Math.max(0, (beleg.bestellungen ?? 0) - 1), stueck })
    }
    tx.update(ref, { status: 'storniert', storniertVon: von, storniertAm: jetzt })
    const tag = ausSchluessel(d.liefertag) ?? new Date()
    tx.set(db.collection(MAIL).doc(), stornoMail({ nummer: d.nummer, baeckereiName: d.baeckereiName, sprache: d.sprache === 'en' ? 'en' : 'de', liefertag: tag, kunde: d.kunde }, von))
    return { ok: true }
  })
}
