import { gleich, hash, istDokId, neuerSchluessel } from './schluessel'
import type { DocumentData, DocumentReference, Firestore, Transaction } from 'firebase-admin/firestore'
import {
  imGebiet, pruefeBestellEingabe, pruefeKorb,
  type BestellAblehnung, type BestellAnsicht, type BestellStatus, type Lieferdaten,
} from '../../src/shared/bestellung'
import { bereinigeEinstellungen, bereinigeKontakt, bereinigeProdukt } from '../../src/shared/bereinigen'
import { ABO_BESTAETIGEN_TAGE } from '../../src/shared/abo'
import { kontaktVollstaendig } from '../../src/shared/neueBaeckerei'
import { datumKurz, locale, uhr } from '../../src/shared/format'
import { istSlug } from '../../src/shared/subdomain'
import { LINK_PERSONENDATEN_TAGE } from '../../src/shared/fristen'
import { bestellschluss, gleicherTag, naechsteLiefertage } from '../../src/shared/liefertage'
import { bestellnummer, summen } from '../../src/shared/preise'
import type { Einstellungen, Produkt, Warenkorb } from '../../src/shared/typen'
import { darf, mitgliedschaftAus } from '../../src/shared/rechte'
import { ausSchluessel, tagSchluessel, wandText, wandzeit } from '../../src/shared/zeit'
import { BAECKEREIEN, SUBDOMAINS } from './anlegen'
import { baeckereiMail, bestaetigungsMail, erinnerungsMail, firmenStornoMail, stornoMail, verschicke } from './mail'
import { SEITEN } from './spiegel'

// Bestellungen kommen ohne Konto. Deshalb prüft der Server alles selbst – gegen die
// veröffentlichte Seite der Bäckerei, also genau das, was die Kundschaft gesehen hat – und
// zählt die Belegung in derselben Transaktion. Wie anlegen.ts: Firestore kommt als Parameter.

export const BESTELLUNGEN = 'bestellungen'
export const BELEGUNG = 'belegung'
export const ABOS = 'abos'

/** Ein Dokument pro Bäckerei und Liefertag: wie viele Sackerl und wie viel Stück vergeben sind. */
const belegungsId = (baeckereiId: string, tag: string) => `${baeckereiId}_${tag}`

/**
 * Die Belegung eines Liefertags. `ablauf` (30 Tage nach dem Liefertag) nimmt die TTL-Richtlinie in
 * firestore.indexes.json: Danach zählt niemand mehr, und das Dokument verschwindet von selbst.
 */
const belegungMit = (baeckereiId: string, liefertag: string, bestellungen: number, stueck: Record<string, number>) => ({
  baeckereiId, liefertag, bestellungen, stueck,
  ablauf: new Date((ausSchluessel(liefertag) ?? new Date()).getTime() + 30 * 86_400_000),
})

/** Mehr offene Bestellungen pro E-Mail, Bäckerei und Liefertag sind eher Unfug als Hunger. */
export const MAX_BESTELLUNGEN_PRO_EMAIL = 3

/**
 * Ob eine Bestellung bei dieser Grenze zählt. Bestellungen einer Firma (firmen.ts) nicht: Ein Hotel mit drei
 * Lieferorten könnte sonst am selben Tag nicht mehr über den Zettel bestellen.
 */
export const zaehltJeEmail = (d: DocumentData) => d.status !== 'storniert' && !d.firmaId

/** Ab dieser Uhrzeit am Vortag geht die Erinnerung raus – frühestens aber nach dem Bestellschluss. */
const ERINNERUNG_AB = '17:00'

export interface Umgebung {
  jetzt?: Date
  /** Basis-URL einer Bäckerei, z. B. https://kornblume.semmelpost.at */
  url: (slug: string) => string
  token?: () => string
}

/** Was die veröffentlichte Seite einer Bäckerei für Bestellungen hergibt, unabhängig vom Liefertag. */
export interface SeitenKontext {
  baeckereiId: string
  slug: string
  name: string
  e: Einstellungen
  produkte: Map<string, Produkt>
  /** Telefon und E-Mail aus dem Impressum – für Rückfragen in E-Mails. */
  kontakt: { telefon: string; email: string } | null
  /** Das Impressum ist vollständig: Ohne weiß die Kundschaft nicht, bei wem sie bestellt. */
  impressum: boolean
  /** Logo und Farbe für E-Mails, wie veröffentlicht. */
  marke: { logoUrl: string | null; farbe: string | null }
  /** E-Mail der Bäckerei für Benachrichtigungen, oder null. */
  melden: { an: string; sprache: 'de' | 'en' } | null
}

/** Alles, was eine Transaktion über eine Bäckerei und einen Liefertag wissen muss. */
export interface Kontext extends SeitenKontext {
  belegungRef: DocumentReference
  bestellungenBisher: number
  stueck: Record<string, number>
}

/** Nur Telefon und E-Mail; null, wenn beides fehlt. */
function kontaktFuerMails(roh: unknown): { telefon: string; email: string } | null {
  const k = bereinigeKontakt(roh)
  return k && (k.telefon || k.email) ? { telefon: k.telefon, email: k.email } : null
}

/** Aus den Dokumenten `baeckereiSeiten/{id}` und `baeckereien/{id}`; null ohne veröffentlichte Seite. */
export function seitenKontext(baeckereiId: string, seite: DocumentData | undefined, baeckerei: DocumentData | undefined): SeitenKontext | null {
  if (!seite) return null
  const b = baeckerei ?? {}
  const n = b.benachrichtigung
  return {
    baeckereiId,
    slug: typeof seite.slug === 'string' ? seite.slug : String(b.slug ?? ''),
    name: typeof seite.name === 'string' ? seite.name : String(b.name ?? ''),
    e: bereinigeEinstellungen(seite.einstellungen),
    kontakt: kontaktFuerMails(seite.kontakt),
    impressum: kontaktVollstaendig(bereinigeKontakt(seite.kontakt)),
    marke: { logoUrl: typeof seite.logoUrl === 'string' ? seite.logoUrl : null, farbe: typeof seite.farbe === 'string' ? seite.farbe : null },
    produkte: new Map(
      (Array.isArray(seite.produkte) ? seite.produkte : [])
        .map((p: DocumentData) => bereinigeProdukt(String(p?.id ?? ''), p))
        .filter((p: Produkt | null): p is Produkt => p !== null)
        .map((p: Produkt) => [p.id, p]),
    ),
    melden: n?.bestellungen === true && typeof n.email === 'string' && n.email ? { an: n.email, sprache: b.sprache === 'en' ? 'en' : 'de' } : null,
  }
}

/** Liest Seite, Belegung und Benachrichtigung – nur lesen, damit die Transaktion danach schreiben darf. */
export async function ladeKontext(tx: Transaction, db: Firestore, baeckereiId: string, tagText: string): Promise<Kontext | null> {
  const belegungRef = db.collection(BELEGUNG).doc(belegungsId(baeckereiId, tagText))
  const [seiteDok, belegungDok, baeckereiDok] = await Promise.all([
    tx.get(db.collection(SEITEN).doc(baeckereiId)),
    tx.get(belegungRef),
    tx.get(db.collection(BAECKEREIEN).doc(baeckereiId)),
  ])
  const k = seitenKontext(baeckereiId, seiteDok.data(), baeckereiDok.data())
  if (!k) return null
  const beleg = belegungDok.data() ?? {}
  return {
    ...k,
    belegungRef,
    bestellungenBisher: typeof beleg.bestellungen === 'number' ? beleg.bestellungen : 0,
    stueck: typeof beleg.stueck === 'object' && beleg.stueck ? { ...beleg.stueck } : {},
  }
}

/**
 * Was am Korb nicht geht: Produkte, die es nicht (mehr) gibt, oder zu wenig Übriges.
 * `bisher` sind die Mengen, die dieselbe Bestellung schon belegt (beim Ändern).
 */
export function pruefeVerfuegbar(k: Kontext, korb: Warenkorb, bisher: Warenkorb = {}): { grund: 'produkt-fehlt' | 'zu-wenig'; produkte: string[] } | null {
  const fehlend = Object.keys(korb).filter((id) => !k.produkte.has(id))
  if (fehlend.length) return { grund: 'produkt-fehlt', produkte: fehlend }
  // Nur was mehr wird, muss ins Kontingent passen: Hat die Bäckerei es inzwischen gesenkt, darf eine
  // Bestellung ihre schon vergebene Menge trotzdem behalten.
  const zuWenig = Object.entries(korb)
    .filter(([id, n]) => n > (bisher[id] ?? 0) && (k.stueck[id] ?? 0) - (bisher[id] ?? 0) + n > k.produkte.get(id)!.kontingent)
    .map(([id]) => id)
  return zuWenig.length ? { grund: 'zu-wenig', produkte: zuWenig } : null
}

const positionenAus = (k: Kontext, korb: Warenkorb) =>
  Object.entries(korb).map(([id, menge]) => {
    const p = k.produkte.get(id)!
    return { id, name: p.name, preis: p.preis, menge }
  })

/** Name und Preis je Produkt, wie sie in einer gespeicherten Bestellung stehen. */
export const positionenVon = (positionen: unknown) => new Map<string, { name: string; preis: number }>(
  (Array.isArray(positionen) ? positionen : [])
    .filter((p): p is { id: string; name: string; preis: number } => typeof p?.id === 'string' && typeof p?.preis === 'number')
    .map((p) => [p.id, { name: String(p.name ?? ''), preis: p.preis }]),
)

export const korbAus = (positionen: unknown): Warenkorb =>
  Object.fromEntries((Array.isArray(positionen) ? positionen : []).map((p: { id: string; menge: number }) => [p.id, p.menge]))

/** Öffnet die Bestellungen der Bäckerei gleich auf dem Liefertag der Bestellung (`tag` als „2026-12-15“). */
export const verwaltungsLink = (u: Umgebung, slug: string, tag: string) => `${u.url(slug)}/verwaltung/bestellungen?tag=${tag}`
/**
 * Der Zettel, vorausgefüllt mit dieser Bestellung („Wieder bestellen“). Derselbe Schlüssel wie
 * im Link zum Ansehen: Der Zettel holt Korb und Adresse damit über bestellungAnsehen, so steht
 * nichts davon in der URL, und es geht auch auf einem anderen Gerät.
 */
const wiederLink = (u: Umgebung, slug: string, id: string, token: string) => `${u.url(slug)}/?wieder=${id}&k=${token}`
export const aboLink = (u: Umgebung, slug: string, id: string, token: string) => `${u.url(slug)}/abo/${id}?k=${token}`

/**
 * Legt eine geprüfte Bestellung an: Bestellung, Belegung, Bestätigung an die Kundschaft,
 * Benachrichtigung an die Bäckerei. Alles Prüfen ist vorher passiert.
 */
export function schreibeBestellung(
  tx: Transaction, db: Firestore, k: Kontext, u: Umgebung,
  b: {
    tag: Date; korb: Warenkorb; daten: Lieferdaten; sprache: 'de' | 'en'; token: string
    /**
     * Gehört zu diesem Abo; `aboToken` ergibt einen frischen Link zum Abo in der E-Mail. `unbestaetigt`:
     * ein neues Abo vom Zettel, das erst über den Link bestätigt werden muss (Double-Opt-In).
     */
    abo?: { id: string; token: string; neu: boolean; gekuerzt?: boolean; unbestaetigt?: boolean }
    /** Von einem Mitglied der Bäckerei eingetragen (uid) – dann bekommt die Bäckerei keine Nachricht darüber. */
    eingetragenVon?: string
    /** Feste Dokument-ID (aus dem Schlüssel der Anfrage), sonst eine zufällige. */
    id?: string
  },
): { id: string; nummer: string } {
  const tagText = tagSchluessel(b.tag)
  const s = summen(b.korb, [...k.produkte.values()], k.e)
  const stueck = { ...k.stueck }
  for (const [id, n] of Object.entries(b.korb)) stueck[id] = (stueck[id] ?? 0) + n
  const schluss = bestellschluss(b.tag, k.e)
  const ref = b.id ? db.collection(BESTELLUNGEN).doc(b.id) : db.collection(BESTELLUNGEN).doc()
  const nummer = bestellnummer()
  const d = b.daten
  const bestellung = {
    baeckereiId: k.baeckereiId,
    baeckereiName: k.name,
    slug: k.slug,
    liefertag: tagText,
    bestellschluss: wandText(schluss),
    nummer,
    status: 'neu' as BestellStatus,
    positionen: positionenAus(k, b.korb),
    zwischensumme: s.zwischensumme,
    lieferung: s.lieferung,
    gesamt: s.gesamt,
    kunde: { name: d.name, email: d.email.toLowerCase(), telefon: d.telefon },
    adresse: { strasse: d.strasse, hausnummer: d.hausnummer, stock: d.stock, plz: d.plz },
    hinweis: d.hinweis,
    zeit: d.zeit,
    zahlung: d.zahlung,
    abo: !!b.abo,
    aboId: b.abo?.id ?? null,
    // Vom Abo angelegt (nicht die Bestellung, mit der das Abo entstand): nur solche
    // storniert das Abo beim Pausieren und Kündigen mit.
    ausAbo: !!b.abo && !b.abo.neu,
    erinnern: d.erinnern,
    // Wer keine Erinnerung will, gilt als erinnert – so lädt erinnere() die Bestellung gar nicht erst.
    erinnert: !d.erinnern,
    ausserhalbGebiet: !imGebiet(d, k.e.liefergebiet),
    // Für spätere E-Mails ohne Kontext (Erinnerung, Storno): wie man die Bäckerei erreicht.
    kontakt: k.kontakt,
    marke: k.marke,
    sprache: b.sprache,
    zugangHash: hash(b.token),
    erstelltAm: u.jetzt ?? new Date(),
    eingetragenVon: b.eingetragenVon ?? null,
  }
  const loc = locale(b.sprache)
  tx.set(ref, bestellung)
  tx.set(k.belegungRef, belegungMit(k.baeckereiId, tagText, k.bestellungenBisher + 1, stueck))
  verschicke(tx, db, bestaetigungsMail(
    { ...bestellung, liefertag: b.tag },
    `${u.url(k.slug)}/bestellung/${ref.id}?k=${b.token}`,
    `${datumKurz(schluss, loc)} ${uhr(schluss, loc)}`,
    b.abo && !b.abo.neu ? 'abo' : 'neu',
    b.abo ? { link: aboLink(u, k.slug, b.abo.id, b.abo.token), gekuerzt: b.abo.gekuerzt, unbestaetigt: b.abo.unbestaetigt } : undefined,
    wiederLink(u, k.slug, ref.id, b.token),
  ))
  if (k.melden && !b.eingetragenVon) {
    verschicke(tx, db, baeckereiMail(k.melden.an, k.melden.sprache, 'neu', { ...bestellung, liefertag: b.tag }, verwaltungsLink(u, k.slug, tagText)))
  }
  return { id: ref.id, nummer }
}

/**
 * Legt das Abo zu einer gerade geschriebenen Bestellung an (gleiche Transaktion). Vom Zettel kommt es
 * unbestätigt: Erst der Klick auf den Link in der E-Mail zeigt, dass die Adresse der Person gehört, die
 * bestellt hat. Trägt die Bäckerei es selbst ein (Telefon, Geschäft), gilt es sofort.
 */
export function legeAboAn(
  tx: Transaction, db: Firestore, k: Kontext, u: Umgebung,
  a: { id: string; token: string; tag: Date; korb: Warenkorb; daten: Lieferdaten; sprache: 'de' | 'en'; eingetragenVon?: string; bestaetigt: boolean },
): void {
  const d = a.daten
  const jetzt = u.jetzt ?? new Date()
  tx.set(db.collection(ABOS).doc(a.id), {
    baeckereiId: k.baeckereiId, slug: k.slug, baeckereiName: k.name,
    wochentag: a.tag.getDay(),
    korb: a.korb,
    positionen: positionenAus(k, a.korb).map(({ id: pid, name, menge }) => ({ id: pid, name, menge })),
    kunde: { name: d.name, email: d.email.toLowerCase(), telefon: d.telefon },
    adresse: { strasse: d.strasse, hausnummer: d.hausnummer, stock: d.stock, plz: d.plz },
    hinweis: d.hinweis, zeit: d.zeit, zahlung: d.zahlung, erinnern: d.erinnern,
    kontakt: k.kontakt, marke: k.marke,
    sprache: a.sprache, status: a.bestaetigt ? 'aktiv' : 'unbestaetigt', pausiertBis: null,
    // Unbestätigte Abos löscht raeumeAuf nach dieser Zeit; bestätigte tragen null und fallen aus der Abfrage.
    verfaelltAm: a.bestaetigt ? null : new Date(jetzt.getTime() + ABO_BESTAETIGEN_TAGE * 86_400_000),
    // Der zuletzt erledigte Liefertag: bis hierher gibt es nichts mehr anzulegen.
    letzterTag: tagSchluessel(a.tag),
    // Leer: Der nächste Lauf von fuehreAbosAus sieht nach und trägt ein, wann das Abo wieder dran ist.
    pruefenAb: '',
    zugangHashes: [hash(a.token)],
    erstelltAm: jetzt,
    eingetragenVon: a.eingetragenVon ?? null,
  })
}

/** Ein Abo, das ein neues für dieselbe E-Mail und denselben Wochentag ausschließt. Unbestätigte zählen nicht – sonst könnte jemand mit fremder E-Mail das echte Abo blockieren. */
export const aboZaehlt = (status: unknown) => status === 'aktiv' || status === 'pausiert'

export type BestellErgebnis =
  | { ok: true; id: string; nummer: string; token: string; abo?: { id: string; token: string } }
  | { ok: false; grund: BestellAblehnung; produkte?: string[] }

/** Eine Bestellung vom Zettel. */
export async function bestelle(db: Firestore, roh: unknown, u: Umgebung): Promise<BestellErgebnis> {
  const geprueft = pruefeBestellEingabe(roh)
  if (!geprueft.ok) return geprueft
  const { slug, korb, daten, sprache } = geprueft.wert
  // Der Slug wird zum Dokumentpfad (`subdomains/<slug>`): Was kein Slug ist, gibt es auch nicht.
  if (!istSlug(slug)) return { ok: false, grund: 'baeckerei-fehlt' }
  const tag = ausSchluessel(geprueft.wert.liefertag)
  if (!tag) return { ok: false, grund: 'tag-nicht-bestellbar' }
  const tagText = tagSchluessel(tag)
  const jetzt = wandzeit(u.jetzt ?? new Date())
  // Mit Schlüssel der Anfrage ist die Bestellung wiederholbar: Ihre ID hängt am Schlüssel, und der
  // Schlüssel selbst öffnet sie (wie sonst der vom Server erzeugte).
  const anfrage = geprueft.wert.anfrage
  const token = anfrage ?? (u.token ?? neuerSchluessel)()
  const feste = anfrage ? hash(`bestellung:${anfrage}`).slice(0, 20) : undefined
  const email = daten.email.toLowerCase()

  return db.runTransaction(async (tx): Promise<BestellErgebnis> => {
    if (feste) {
      const schon = (await tx.get(db.collection(BESTELLUNGEN).doc(feste))).data()
      if (schon) return mitSchluessel(schon, token) ? { ok: true, id: feste, nummer: String(schon.nummer), token } : { ok: false, grund: 'eingabe-ungueltig' }
    }
    const adresse = await tx.get(db.collection(SUBDOMAINS).doc(slug))
    const baeckereiId = adresse.exists ? adresse.data()?.baeckereiId : null
    if (typeof baeckereiId !== 'string') return { ok: false, grund: 'baeckerei-fehlt' }
    const [k, gleicheEmail, gleichesAbo] = await Promise.all([
      ladeKontext(tx, db, baeckereiId, tagText),
      tx.get(db.collection(BESTELLUNGEN).where('baeckereiId', '==', baeckereiId).where('liefertag', '==', tagText).where('kunde.email', '==', email)),
      daten.abo
        ? tx.get(db.collection(ABOS).where('baeckereiId', '==', baeckereiId).where('kunde.email', '==', email).where('wochentag', '==', tag.getDay()))
        : Promise.resolve(null),
    ])
    if (!k) return { ok: false, grund: 'baeckerei-fehlt' }
    if (!k.impressum) return { ok: false, grund: 'nicht-bereit' }

    if (!naechsteLiefertage(jetzt, k.e).some((t) => gleicherTag(t, tag))) return { ok: false, grund: 'tag-nicht-bestellbar' }
    if (!k.e.zeitfenster.includes(daten.zeit)) return { ok: false, grund: 'zeit-ungueltig' }
    if (daten.zahlung === 'karte' && !k.e.kartenzahlung) return { ok: false, grund: 'zahlung-ungueltig' }
    const fehlt = pruefeVerfuegbar(k, korb)
    if (fehlt?.grund === 'produkt-fehlt') return { ok: false, ...fehlt }
    if (k.e.kapazitaet > 0 && k.bestellungenBisher >= k.e.kapazitaet) return { ok: false, grund: 'voll' }
    if (fehlt) return { ok: false, ...fehlt }
    if (gleicheEmail.docs.filter((d) => zaehltJeEmail(d.data())).length >= MAX_BESTELLUNGEN_PRO_EMAIL) {
      return { ok: false, grund: 'zu-viele-bestellungen' }
    }

    // Ein Abo pro E-Mail, Bäckerei und Wochentag; ändern geht über den Link des bestehenden.
    if (gleichesAbo?.docs.some((d) => aboZaehlt(d.data().status))) return { ok: false, grund: 'abo-schon-da' }

    const abo = daten.abo ? { id: db.collection(ABOS).doc().id, token: (u.token ?? neuerSchluessel)(), neu: true, unbestaetigt: true } : undefined
    const { id, nummer } = schreibeBestellung(tx, db, k, u, { tag, korb, daten, sprache, token, abo, id: feste })
    if (abo) legeAboAn(tx, db, k, u, { id: abo.id, token: abo.token, tag, korb, daten, sprache, bestaetigt: false })
    return { ok: true, id, nummer, token, abo: abo ? { id: abo.id, token: abo.token } : undefined }
  })
}

function stornierbar(d: DocumentData, jetzt: Date): boolean {
  return d.status === 'neu' && wandText(wandzeit(jetzt)) < String(d.bestellschluss)
}

export function mitSchluessel(d: DocumentData | undefined, token: unknown): boolean {
  return !!d && typeof token === 'string' && token.length <= 200 && typeof d.zugangHash === 'string' && gleich(d.zugangHash, hash(token))
}

export async function sieheBestellung(db: Firestore, id: unknown, token: unknown, jetzt = new Date()): Promise<BestellAnsicht | null> {
  if (!istDokId(id)) return null
  const d = (await db.collection(BESTELLUNGEN).doc(id).get()).data()
  if (!d || !mitSchluessel(d, token)) return null
  const grenze = tagSchluessel(new Date(wandzeit(jetzt).getTime() - LINK_PERSONENDATEN_TAGE * 86_400_000))
  const alt = String(d.liefertag) < grenze
  return {
    nummer: d.nummer, baeckereiName: d.baeckereiName, liefertag: d.liefertag, zeit: d.zeit, status: d.status,
    positionen: d.positionen, zwischensumme: d.zwischensumme, lieferung: d.lieferung, gesamt: d.gesamt,
    zahlung: d.zahlung,
    ...(alt
      ? { name: '', adresse: { strasse: '', hausnummer: '', stock: '', plz: '' }, hinweis: '', ohnePersonendaten: true }
      : { name: d.kunde?.name ?? '', adresse: d.adresse, hinweis: d.hinweis ?? '' }),
    bestellschluss: d.bestellschluss, stornierbar: stornierbar(d, jetzt), erinnern: d.erinnern !== false, abo: d.abo === true,
  }
}

export type AenderErgebnis = { ok: true } | { ok: false; grund: BestellAblehnung; produkte?: string[] }

/**
 * Ändert Korb, Lieferfenster, Notiz und Erinnerung einer Bestellung – bis zum Bestellschluss
 * und solange nichts gepackt ist. Die alten Mengen werden freigegeben und die neuen belegt,
 * in einer Transaktion; Adresse und Name bleiben (dafür: stornieren und neu bestellen).
 */
export async function aendere(db: Firestore, id: unknown, token: unknown, roh: unknown, u: Umgebung): Promise<AenderErgebnis> {
  if (!istDokId(id)) return { ok: false, grund: 'nicht-gefunden' }
  const a = (typeof roh === 'object' && roh !== null ? roh : {}) as Record<string, unknown>
  const korb = pruefeKorb(a.korb)
  const hinweis = typeof a.hinweis === 'string' ? a.hinweis.trim() : ''
  if (!korb) return { ok: false, grund: 'korb-leer' }
  if (typeof a.zeit !== 'string' || hinweis.length > 200) return { ok: false, grund: 'eingabe-ungueltig' }
  const zeit = a.zeit
  const jetzt = u.jetzt ?? new Date()
  const ref = db.collection(BESTELLUNGEN).doc(id)

  return db.runTransaction(async (tx): Promise<AenderErgebnis> => {
    const d = (await tx.get(ref)).data()
    if (!d || !mitSchluessel(d, token)) return { ok: false, grund: 'nicht-gefunden' }
    if (!stornierbar(d, jetzt)) return { ok: false, grund: 'zu-spaet' }
    const k = await ladeKontext(tx, db, String(d.baeckereiId), String(d.liefertag))
    if (!k) return { ok: false, grund: 'baeckerei-fehlt' }
    if (!k.e.zeitfenster.includes(zeit)) return { ok: false, grund: 'zeit-ungueltig' }
    const alt = korbAus(d.positionen)
    const altePositionen = positionenVon(d.positionen)
    // Was die Bäckerei inzwischen pausiert oder vom Zettel genommen hat, darf in der Bestellung bleiben –
    // höchstens in der bisherigen Menge. Sonst ginge es schon verloren, wenn jemand nur das Lieferfenster
    // ändert. Alles andere muss es auf dem Zettel geben.
    const neuerKorb = Object.fromEntries(Object.entries(korb).filter(([pid, n]) => k.produkte.has(pid) || !altePositionen.has(pid) || n > (alt[pid] ?? 0)))
    const fehlt = pruefeVerfuegbar(k, neuerKorb, alt)
    if (fehlt) return { ok: false, ...fehlt }

    const stueck = { ...k.stueck }
    for (const [pid, n] of Object.entries(alt)) stueck[pid] = Math.max(0, (stueck[pid] ?? 0) - n)
    for (const [pid, n] of Object.entries(korb)) stueck[pid] = (stueck[pid] ?? 0) + n
    // Der Preis, zu dem bestellt wurde, gilt weiter; ist ein Produkt inzwischen billiger, der neue.
    const preise = new Map<string, { name: string; preis: number }>()
    for (const [pid, p] of altePositionen) preise.set(pid, p)
    for (const p of k.produkte.values()) {
      const vorher = preise.get(p.id)
      preise.set(p.id, { name: p.name, preis: vorher ? Math.min(vorher.preis, p.preis) : p.preis })
    }
    const s = summen(korb, [...preise].map(([id, p]) => ({ id, preis: p.preis }) as Produkt), k.e)
    const neu = {
      positionen: Object.entries(korb).map(([id, menge]) => ({ id, name: preise.get(id)!.name, preis: preise.get(id)!.preis, menge })),
      zwischensumme: s.zwischensumme, lieferung: s.lieferung, gesamt: s.gesamt,
      zeit, hinweis, erinnern: a.erinnern !== false, erinnert: a.erinnern === false, geaendertAm: jetzt,
    }
    tx.set(k.belegungRef, belegungMit(k.baeckereiId, d.liefertag, k.bestellungenBisher, stueck))
    tx.update(ref, neu)

    const tag = ausSchluessel(d.liefertag)!
    const schluss = bestellschluss(tag, k.e)
    const sprache = d.sprache === 'en' ? 'en' : 'de'
    const loc = locale(sprache)
    const ganz = { ...d, ...neu, sprache, liefertag: tag } as unknown as Parameters<typeof bestaetigungsMail>[0]
    verschicke(tx, db, bestaetigungsMail(ganz, `${u.url(k.slug)}/bestellung/${id}?k=${token}`, `${datumKurz(schluss, loc)} ${uhr(schluss, loc)}`, 'geaendert', undefined, d.abo === true ? undefined : wiederLink(u, k.slug, id, String(token))))
    if (k.melden) verschicke(tx, db, baeckereiMail(k.melden.an, k.melden.sprache, 'geaendert', ganz, verwaltungsLink(u, k.slug, d.liefertag)))
    return { ok: true }
  })
}

export type StornoErgebnis = { ok: true } | { ok: false; grund: 'nicht-gefunden' | 'zu-spaet' | 'schon-geliefert' }

/**
 * Storniert eine Bestellung und gibt ihre Plätze frei. Die Kundschaft (mit dem Schlüssel aus
 * der E-Mail) nur bis zum Bestellschluss und solange nichts gepackt ist; die Bäckerei (ein
 * Mitglied, per `uid`) bis zur Lieferung. Zweimal stornieren ist kein Fehler.
 */
export async function storniere(
  db: Firestore, id: unknown, wer: { token?: unknown; uid?: string; imAuftragDesAbos?: boolean; wegenAbo?: boolean }, jetzt = new Date(), u?: Umgebung,
): Promise<StornoErgebnis> {
  if (!istDokId(id)) return { ok: false, grund: 'nicht-gefunden' }
  const ref = db.collection(BESTELLUNGEN).doc(id)
  return db.runTransaction(async (tx): Promise<StornoErgebnis> => {
    const d = (await tx.get(ref)).data()
    if (!d) return { ok: false, grund: 'nicht-gefunden' }
    const k = await ladeKontext(tx, db, String(d.baeckereiId), String(d.liefertag))

    let von: 'kunde' | 'baeckerei'
    // Pausieren oder Kündigen eines Abos storniert dessen offene Bestellungen – wie die Kundschaft.
    if (mitSchluessel(d, wer.token) || wer.imAuftragDesAbos) {
      von = 'kunde'
    } else if (wer.uid) {
      const b = await tx.get(db.collection(BAECKEREIEN).doc(String(d.baeckereiId)))
      if (!darf(mitgliedschaftAus(b.data(), wer.uid), 'bestellungen')) return { ok: false, grund: 'nicht-gefunden' }
      von = 'baeckerei'
    } else {
      return { ok: false, grund: 'nicht-gefunden' }
    }

    if (d.status === 'storniert') return { ok: true }
    if (d.status === 'geliefert') return { ok: false, grund: 'schon-geliefert' }
    if (von === 'kunde' && !stornierbar(d, jetzt)) return { ok: false, grund: 'zu-spaet' }

    // Bestellungen einer Firma stehen nicht in der Belegung (firmen.ts), also ist dort auch nichts freizugeben.
    if (k && !d.firmaId) {
      const stueck = { ...k.stueck }
      for (const [pid, n] of Object.entries(korbAus(d.positionen))) stueck[pid] = Math.max(0, (stueck[pid] ?? 0) - n)
      tx.set(k.belegungRef, belegungMit(k.baeckereiId, d.liefertag, Math.max(0, k.bestellungenBisher - 1), stueck))
    }
    // `durchAbo`: storniert, weil das Abo pausiert oder gekündigt wurde. Wird die Pause aufgehoben,
    // legt das Abo solche Tage wieder an (abo.ts) – ein Storno über den Link der Bestellung bleibt.
    // `erinnert: true`: Sonst fände die Abfrage der Erinnerung die stornierte Bestellung bis Mitternacht alle 15 Minuten wieder.
    tx.update(ref, { status: 'storniert', storniertVon: von, storniertAm: jetzt, durchAbo: !!(wer.imAuftragDesAbos || wer.wegenAbo), erinnert: true })
    const tag = ausSchluessel(d.liefertag) ?? new Date()
    const post = { nummer: d.nummer, baeckereiName: d.baeckereiName, sprache: d.sprache === 'en' ? 'en' as const : 'de' as const, liefertag: tag, kunde: d.kunde, kontakt: k?.kontakt ?? d.kontakt ?? null, marke: k?.marke ?? d.marke ?? null }
    verschicke(tx, db, d.firmaId ? firmenStornoMail(post) : stornoMail(post, von))
    if (von === 'kunde' && k?.melden && u) {
      verschicke(tx, db, baeckereiMail(k.melden.an, k.melden.sprache, 'storniert', { ...d, liefertag: tag } as Parameters<typeof baeckereiMail>[3], verwaltungsLink(u, k.slug, d.liefertag)))
    }
    return { ok: true }
  })
}

/**
 * Erinnerung am Vorabend: für Bestellungen von morgen, deren Bestellschluss vorbei ist, ab
 * ERINNERUNG_AB. Liegt der Bestellschluss erst am Liefertag selbst (`tageVorher: 0`), wäre er am
 * Vorabend nie vorbei – solche Bestellungen werden trotzdem am Vorabend erinnert. Läuft regelmäßig (alle 15 Minuten); `erinnert` verhindert doppelte E-Mails.
 * Gibt zurück, wie viele Erinnerungen geschrieben wurden.
 */
export async function erinnere(db: Firestore, jetzt = new Date()): Promise<number> {
  const wand = wandzeit(jetzt)
  const morgen = new Date(wand)
  morgen.setHours(0, 0, 0, 0)
  morgen.setDate(morgen.getDate() + 1)
  const morgenText = tagSchluessel(morgen)
  const jetztText = wandText(wand)
  const ab = `${tagSchluessel(wand)}T${ERINNERUNG_AB.padStart(5, '0')}`
  if (jetztText < ab) return 0

  const offen = await db.collection(BESTELLUNGEN).where('liefertag', '==', morgenText).where('erinnert', '==', false).get()
  const faellig = offen.docs.filter((dok) => {
    const d = dok.data()
    const schluss = String(d.bestellschluss)
    return d.erinnern !== false && (d.status === 'neu' || d.status === 'gepackt') && (schluss <= jetztText || schluss >= morgenText)
  })
  // In Stapeln: ein Firestore-Batch fasst 500 Schreibvorgänge, hier zwei pro Bestellung.
  for (let i = 0; i < faellig.length; i += 200) {
    const stapel = db.batch()
    for (const dok of faellig.slice(i, i + 200)) {
      const d = dok.data()
      verschicke(stapel, db, erinnerungsMail({ ...d, sprache: d.sprache === 'en' ? 'en' : 'de', liefertag: morgen } as Parameters<typeof erinnerungsMail>[0]))
      stapel.update(dok.ref, { erinnert: true })
    }
    await stapel.commit()
  }
  return faellig.length
}
