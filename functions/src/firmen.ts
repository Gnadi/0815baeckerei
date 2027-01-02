import type { DocumentData, Firestore, Transaction } from 'firebase-admin/firestore'
import type { BestellAblehnung, BestellStatus } from '../../src/shared/bestellung'
import { bereinigeDauer, hatPlan, produkteIm } from '../../src/shared/dauer'
import {
  bereinigeFirma, einstellungenFuer, firmenTage, MAX_FIRMEN, pruefeFirma, pruefeFirmenBestellung,
  type FirmenAnsicht, type FirmenFehler,
} from '../../src/shared/firma'
import { datumKurz, locale, uhr } from '../../src/shared/format'
import { bestellschluss, gleicherTag } from '../../src/shared/liefertage'
import { bestellnummer } from '../../src/shared/preise'
import { ausSchluessel, tagSchluessel, wandText, wandzeit } from '../../src/shared/zeit'
import { BAECKEREIEN } from './anlegen'
import { BESTELLUNGEN, korbAus, mitSchluessel, positionenVon, seitenKontext, verwaltungsLink, type Umgebung } from './bestellung'
import { versucheAbgleich } from './dauer'
import { anrede, darfFirmen, FIRMEN, firmenBestellId, firmenBestellung, firmenKontext, firmenLink, nurFuerFirmen } from './firmenBestellung'
import { baeckereiMail, dauerMail, firmenLinkMail, firmenMail, verschicke } from './mail'
import { hash, istDokId, neuerSchluessel } from './schluessel'
import { SEITEN } from './spiegel'

// Geschäftskund:innen: Hotels, Cafés, Büros mit eigener Preisliste, eigenen Lieferorten und Rechnung.
// Die Bäckerei verwaltet sie (Recht „firmen“), die Firma bestellt unter /b2b mit einem geheimen Link.
// `firmen/` schreibt nur dieses Modul. Die Bestellungen liegen bei allen anderen in `bestellungen/`, damit Liste,
// Tour, Produktion und Packzettel sie ohne Zutun mitnehmen – aber nie in `belegung/`: Die ist öffentlich lesbar,
// und wie viel ein Hotel bestellt, geht niemanden etwas an. Deshalb haben Firmen auch ihre eigenen Höchstmengen
// und nehmen den Haushalten nichts vom Kontingent weg.
// Wie die anderen Module: Firestore kommt als Parameter (tests/emulator/).

export { FIRMEN }

type Nein<G extends string> = { ok: false; grund: G; produkte?: string[] }
export type FirmaErgebnis = { ok: true; id: string; link?: string } | Nein<FirmenFehler | 'nicht-erlaubt' | 'nicht-gefunden' | 'zu-viele-firmen'>

const objekt = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {})

/** Kontakt und Aussehen der Bäckerei für die E-Mail; ohne veröffentlichte Seite nur der Name. */
async function absender(tx: Transaction, db: Firestore, baeckereiId: string, b: DocumentData) {
  const k = seitenKontext(baeckereiId, (await tx.get(db.collection(SEITEN).doc(baeckereiId))).data(), b)
  return { baeckereiName: k?.name || String(b.name ?? ''), kontakt: k?.kontakt ?? null, marke: k?.marke ?? null }
}

/**
 * Legt eine Firma an oder ändert sie. Beim Anlegen entsteht ihr Link; die Antwort ist die einzige Stelle, an der
 * ihn die Bäckerei zu sehen bekommt (gespeichert wird nur der Hash). Mit `senden` geht er auch an die Firma.
 */
export async function speichereFirma(db: Firestore, uid: string, roh: unknown, u: Umgebung): Promise<FirmaErgebnis> {
  const d = objekt(roh)
  const geprueft = pruefeFirma(d.firma)
  if (!geprueft.ok) return geprueft
  const firma = geprueft.wert
  // Das Callable-SDK schickt ein fehlendes Feld als null, nicht als undefined: Beides heißt „neu anlegen“.
  const alteId = d.id ?? undefined
  if (alteId !== undefined && !istDokId(alteId)) return { ok: false, grund: 'nicht-gefunden' }
  const jetzt = u.jetzt ?? new Date()
  const token = (u.token ?? neuerSchluessel)()

  let mitPlan = false
  const ergebnis = await db.runTransaction(async (tx): Promise<FirmaErgebnis> => {
    const b = await darfFirmen(tx, db, d.baeckereiId, uid)
    if (!b) return { ok: false, grund: 'nicht-erlaubt' }
    const baeckereiId = d.baeckereiId as string
    if (alteId !== undefined) {
      const ref = db.collection(FIRMEN).doc(alteId)
      // Die Bäckerei-ID steht in der Firma und wird nie aus der Anfrage übernommen: Sonst ließe sich eine fremde Firma kapern.
      const alt = (await tx.get(ref)).data()
      if (alt?.baeckereiId !== baeckereiId) return { ok: false, grund: 'nicht-gefunden' }
      const dauer = bereinigeDauer(alt.dauer)
      mitPlan = hatPlan(dauer.plan)
      const war = alt.aktiv !== false
      const von = mitPlan && war !== firma.aktiv ? await absender(tx, db, baeckereiId, b) : null
      // Andere Preise, Orte oder Tage gelten auch für die Dauerbestellung; '' merkt den Abgleich vor (dauer.ts).
      tx.update(ref, { ...firma, geaendertAm: jetzt, ...(mitPlan ? { dauerAb: '' } : {}) })
      // Angehalten heißt: Es kommt nichts mehr aus dem Plan. Das muss die Firma wissen, bevor morgen nichts dasteht.
      if (von) verschicke(tx, db, dauerMail({ ...von, firma }, firma.aktiv ? 'wieder' : 'angehalten', dauer, null))
      return { ok: true, id: alteId }
    }
    const [anzahl, von] = await Promise.all([
      tx.get(db.collection(FIRMEN).where('baeckereiId', '==', baeckereiId).count()),
      absender(tx, db, baeckereiId, b),
    ])
    if (anzahl.data().count >= MAX_FIRMEN) return { ok: false, grund: 'zu-viele-firmen' }
    const ref = db.collection(FIRMEN).doc()
    const link = firmenLink(u, String(b.slug), ref.id, token)
    tx.set(ref, { ...firma, baeckereiId, zugangHash: hash(token), linkAm: jetzt, erstelltAm: jetzt, erstelltVon: uid })
    if (d.senden === true) verschicke(tx, db, firmenLinkMail({ ...von, firma }, 'neu', link))
    return { ok: true, id: ref.id, link }
  })
  if (ergebnis.ok && mitPlan) await versucheAbgleich(db, ergebnis.id, u)
  return ergebnis
}

/** Ein neuer Link; der alte gilt sofort nicht mehr. Für „Link verloren“ und „die Person ist nicht mehr dort“. */
export async function erneuereFirmenLink(db: Firestore, uid: string, roh: unknown, u: Umgebung): Promise<FirmaErgebnis> {
  const d = objekt(roh)
  const id = d.id
  if (!istDokId(id)) return { ok: false, grund: 'nicht-gefunden' }
  const token = (u.token ?? neuerSchluessel)()
  return db.runTransaction(async (tx): Promise<FirmaErgebnis> => {
    const b = await darfFirmen(tx, db, d.baeckereiId, uid)
    if (!b) return { ok: false, grund: 'nicht-erlaubt' }
    const ref = db.collection(FIRMEN).doc(id)
    const f = (await tx.get(ref)).data()
    if (!f || f.baeckereiId !== d.baeckereiId) return { ok: false, grund: 'nicht-gefunden' }
    const von = await absender(tx, db, f.baeckereiId, b)
    const link = firmenLink(u, String(b.slug), id, token)
    tx.update(ref, { zugangHash: hash(token), linkAm: u.jetzt ?? new Date() })
    if (d.senden === true) verschicke(tx, db, firmenLinkMail({ ...von, firma: bereinigeFirma(f) }, 'erneuert', link))
    return { ok: true, id, link }
  })
}

/**
 * Löscht eine Firma samt Link und Dauerbestellung. Was sie selbst bestellt hat, bleibt: Offenes wird noch geliefert,
 * Geliefertes braucht die Bäckerei für die Rechnung. Was nur der Wochenplan angelegt hat und noch zu stornieren wäre,
 * geht mit ihm. Sie verschwinden nach derselben Frist wie alle anderen (aufraeumen.ts).
 */
export async function loescheFirma(db: Firestore, uid: string, roh: unknown, jetzt = new Date()): Promise<FirmaErgebnis> {
  const d = objekt(roh)
  const id = d.id
  if (!istDokId(id)) return { ok: false, grund: 'nicht-gefunden' }
  return db.runTransaction(async (tx): Promise<FirmaErgebnis> => {
    const b = await darfFirmen(tx, db, d.baeckereiId, uid)
    if (!b) return { ok: false, grund: 'nicht-erlaubt' }
    const ref = db.collection(FIRMEN).doc(id)
    const f = (await tx.get(ref)).data()
    if (f?.baeckereiId !== d.baeckereiId) return { ok: false, grund: 'nicht-gefunden' }
    const dauer = bereinigeDauer(f!.dauer)
    if (hatPlan(dauer.plan)) {
      const wand = wandzeit(jetzt)
      const [von, offen] = await Promise.all([
        absender(tx, db, f!.baeckereiId, b),
        tx.get(db.collection(BESTELLUNGEN).where('firmaId', '==', id).where('liefertag', '>=', tagSchluessel(wand))),
      ])
      for (const x of offen.docs) if (x.data().ausDauer === true && x.data().status === 'neu' && x.data().bestellschluss > wandText(wand)) tx.delete(x.ref)
      if (f!.aktiv !== false) verschicke(tx, db, dauerMail({ ...von, firma: bereinigeFirma(f) }, 'angehalten', dauer, null))
    }
    tx.delete(ref)
    return { ok: true, id }
  })
}

const adresseText = (a: DocumentData | undefined) => `${a?.strasse ?? ''} ${a?.hausnummer ?? ''}${a?.stock ? `/${a.stock}` : ''}, ${a?.plz ?? ''}`

/** Was die Firma hinter ihrem Link sieht, oder null bei falschem Schlüssel. */
export async function sieheFirma(db: Firestore, id: unknown, token: unknown, jetzt = new Date()): Promise<FirmenAnsicht | null> {
  if (!istDokId(id)) return null
  const roh = (await db.collection(FIRMEN).doc(id).get()).data()
  if (!roh || !mitSchluessel(roh, token)) return null
  const f = bereinigeFirma(roh)
  const wand = wandzeit(jetzt)
  const [seite, eigenes, bestellungen] = await Promise.all([
    db.collection(SEITEN).doc(String(roh.baeckereiId)).get(),
    nurFuerFirmen(db, String(roh.baeckereiId)).get(),
    db.collection(BESTELLUNGEN).where('firmaId', '==', id).where('liefertag', '>=', tagSchluessel(wand)).orderBy('liefertag').get(),
  ])
  const k = firmenKontext(String(roh.baeckereiId), seite.data(), undefined, eigenes)
  if (!k) return null
  const zustand = !f.aktiv ? 'pausiert' : k.impressum ? 'offen' : 'nicht-bereit'
  const e = einstellungenFuer(k.e, f)
  const dauer = bereinigeDauer(roh.dauer)
  return {
    baeckereiName: k.name, name: f.name, zustand, kontakt: k.kontakt, sprache: f.sprache,
    orte: f.orte.map(({ hinweis: _h, ...ort }) => ort),
    // In der Reihenfolge des Zettels, danach das Gebäck nur für Firmen; was die Bäckerei gerade pausiert hat, fehlt.
    produkte: [...k.produkte.values()].flatMap((p) => {
      const preis = f.preise.find((x) => x.produktId === p.id)
      return preis ? [{ id: p.id, name: p.name, notiz: p.notiz, allergene: p.allergene, preis: preis.preis, hoechstens: preis.hoechstens }] : []
    }),
    tage: zustand === 'offen' ? firmenTage(wand, k.e, f).map((t) => ({ tag: tagSchluessel(t), schluss: wandText(bestellschluss(t, e)) })) : [],
    liefertage: f.liefertage,
    dauer,
    // Im Plan, aber gerade nicht zu haben: Ohne eigene Zeile verschwände es beim nächsten Speichern.
    fehlend: [...produkteIm(dauer.plan)].filter((pid) => !k.produkte.has(pid) || !f.preise.some((p) => p.produktId === pid)).map((pid) => ({ id: pid, name: k.produkte.get(pid)?.name ?? dauer.namen[pid] ?? pid })),
    bestellungen: bestellungen.docs.map((x) => x.data()).map((b) => ({
      ort: String(b.firmaOrt ?? ''), wohin: `${b.firmaOrtName ? `${b.firmaOrtName}, ` : ''}${adresseText(b.adresse)}`,
      liefertag: String(b.liefertag), zeit: String(b.zeit ?? ''), nummer: String(b.nummer ?? ''), status: b.status as BestellStatus,
      storniertVon: b.storniertVon ?? null, positionen: b.positionen ?? [], gesamt: Number(b.gesamt) || 0, hinweis: String(b.hinweis ?? ''), ausDauer: b.ausDauer === true,
    })),
  }
}

export type FirmenBestellErgebnis = { ok: true; art: 'neu' | 'geaendert' | 'storniert' | 'gleich'; nummer: string } | Nein<BestellAblehnung>

/**
 * Was eine Firma für einen Ort und Liefertag bestellt. Je Ort und Tag gibt es genau eine Bestellung mit fester ID:
 * Ein zweites Absenden ändert sie (oder tut nichts, wenn alles gleich ist), ein leerer Korb storniert sie. So kann
 * weder ein Doppelklick noch ein Funkloch zweimal Frühstück fürs Hotel bestellen.
 */
export async function bestelleAlsFirma(db: Firestore, id: unknown, token: unknown, roh: unknown, u: Umgebung): Promise<FirmenBestellErgebnis> {
  if (!istDokId(id)) return { ok: false, grund: 'nicht-gefunden' }
  const eingabe = pruefeFirmenBestellung(roh)
  const tag = eingabe ? ausSchluessel(eingabe.liefertag) : null
  if (!eingabe) return { ok: false, grund: 'eingabe-ungueltig' }
  if (!tag) return { ok: false, grund: 'tag-nicht-bestellbar' }
  const { korb, hinweis } = eingabe
  const tagText = tagSchluessel(tag)
  const jetzt = u.jetzt ?? new Date()
  const leer = Object.keys(korb).length === 0
  const ref = db.collection(BESTELLUNGEN).doc(firmenBestellId(id, eingabe.ort, tagText))

  return db.runTransaction(async (tx): Promise<FirmenBestellErgebnis> => {
    const fRoh = (await tx.get(db.collection(FIRMEN).doc(id))).data()
    if (!fRoh || !mitSchluessel(fRoh, token)) return { ok: false, grund: 'nicht-gefunden' }
    const f = bereinigeFirma(fRoh)
    const baeckereiId = String(fRoh.baeckereiId)
    const [seite, baeckerei, eigenes, altDok, amTag] = await Promise.all([
      tx.get(db.collection(SEITEN).doc(baeckereiId)),
      tx.get(db.collection(BAECKEREIEN).doc(baeckereiId)),
      tx.get(nurFuerFirmen(db, baeckereiId)),
      tx.get(ref),
      tx.get(db.collection(BESTELLUNGEN).where('firmaId', '==', id).where('liefertag', '==', tagText)),
    ])
    const k = firmenKontext(baeckereiId, seite.data(), baeckerei.data(), eigenes)
    if (!k) return { ok: false, grund: 'baeckerei-fehlt' }
    if (!k.impressum) return { ok: false, grund: 'nicht-bereit' }
    if (!f.aktiv) return { ok: false, grund: 'pausiert' }
    const ort = f.orte.find((o) => o.id === eingabe.ort)
    if (!ort) return { ok: false, grund: 'eingabe-ungueltig' }
    if (!firmenTage(wandzeit(jetzt), k.e, f).some((t) => gleicherTag(t, tag))) return { ok: false, grund: 'tag-nicht-bestellbar' }

    const gespeichert = altDok.data()
    // Hat die Bäckerei den Tag abgesagt, bestellt die Firma ihn nicht einfach wieder: Das klärt man am Telefon.
    if (gespeichert?.status === 'storniert' && gespeichert.storniertVon === 'baeckerei') return { ok: false, grund: 'tag-storniert' }
    if (gespeichert?.status === 'gepackt' || gespeichert?.status === 'geliefert') return { ok: false, grund: 'zu-spaet' }
    const alt = gespeichert?.status === 'neu' ? gespeichert : undefined
    const schluss = bestellschluss(tag, einstellungenFuer(k.e, f))
    const loc = locale(f.sprache)
    const melde = (art: 'neu' | 'geaendert' | 'storniert', b: DocumentData) => {
      const mit = { ...b, liefertag: tag } as Parameters<typeof firmenMail>[0]
      verschicke(tx, db, firmenMail({ ...mit, anrede: anrede(f) }, art, { link: firmenLink(u, k.slug, id, String(token)), schluss: `${datumKurz(schluss, loc)} ${uhr(schluss, loc)}` }))
      if (k.melden) verschicke(tx, db, baeckereiMail(k.melden.an, k.melden.sprache, art, mit, verwaltungsLink(u, k.slug, tagText)))
    }

    if (leer) {
      if (!alt) return { ok: false, grund: 'korb-leer' }
      tx.update(ref, { status: 'storniert', storniertVon: 'kunde', storniertAm: jetzt, ausDauer: false })
      melde('storniert', alt)
      return { ok: true, art: 'storniert', nummer: String(alt.nummer) }
    }

    const bisher = korbAus(alt?.positionen)
    const altePositionen = positionenVon(alt?.positionen)
    const preise = new Map(f.preise.map((p) => [p.produktId, p]))
    // Was inzwischen pausiert oder aus der Preisliste gefallen ist, darf in der bisherigen Menge bleiben (wie `aendere`).
    const fehlend = Object.entries(korb).filter(([pid, n]) => !(preise.has(pid) && k.produkte.has(pid)) && n > (bisher[pid] ?? 0)).map(([pid]) => pid)
    if (fehlend.length) return { ok: false, grund: 'produkt-fehlt', produkte: fehlend }

    // Die Höchstmenge gilt je Tag über alle Orte. Gezählt wird in derselben Transaktion: Bestellen zwei Filialen
    // zugleich, sieht die zweite die Menge der ersten.
    const woanders: Record<string, number> = {}
    for (const x of amTag.docs) {
      if (x.id === ref.id || x.data().status === 'storniert') continue
      for (const [pid, n] of Object.entries(korbAus(x.data().positionen))) woanders[pid] = (woanders[pid] ?? 0) + n
    }
    const zuViel = Object.entries(korb).filter(([pid, n]) => {
      const max = preise.get(pid)?.hoechstens ?? null
      return max !== null && n > (bisher[pid] ?? 0) && n + (woanders[pid] ?? 0) > max
    }).map(([pid]) => pid)
    if (zuViel.length) return { ok: false, grund: 'zu-wenig', produkte: zuViel }

    const positionen = Object.entries(korb).map(([pid, menge]) => {
      const vorher = altePositionen.get(pid)
      const neu = k.produkte.has(pid) ? preise.get(pid)?.preis : undefined
      // Der Preis, zu dem bestellt wurde, gilt weiter; ist er in der Preisliste inzwischen niedriger, der neue.
      const preis = vorher && neu !== undefined ? Math.min(vorher.preis, neu) : (vorher?.preis ?? neu ?? 0)
      return { id: pid, name: k.produkte.get(pid)?.name ?? vorher?.name ?? pid, preis, menge }
    })
    if (alt && alt.hinweis === hinweis && gleicheMengen(bisher, korb)) return { ok: true, art: 'gleich', nummer: String(alt.nummer) }

    const bestellung = {
      // `ausDauer: false`: Ab jetzt gilt für diesen Tag, was hier steht, nicht mehr der Wochenplan.
      ...firmenBestellung(k, id, f, ort, tag, schluss, { positionen, hinweis, ausDauer: false }),
      nummer: alt ? String(alt.nummer) : bestellnummer(),
      erstelltAm: alt?.erstelltAm ?? jetzt, geaendertAm: alt ? jetzt : null,
    }
    tx.set(ref, bestellung)
    const art = alt ? 'geaendert' : 'neu'
    melde(art, bestellung)
    return { ok: true, art, nummer: bestellung.nummer }
  })
}

function gleicheMengen(a: Record<string, number>, b: Record<string, number>): boolean {
  const ids = Object.keys(a)
  return ids.length === Object.keys(b).length && ids.every((id) => a[id] === b[id])
}
