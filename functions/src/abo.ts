import type { DocumentData, Firestore, Transaction } from 'firebase-admin/firestore'
import { MAX_ABO_SCHLUESSEL, type AboAktion, type AboAnsicht, type AboStatus } from '../../src/shared/abo'
import { pruefeKorb, type Lieferdaten } from '../../src/shared/bestellung'
import { bereinigeEinstellungen } from '../../src/shared/bereinigen'
import { bestellschluss, istGeschlossen, istLiefertag, naechsteLiefertage } from '../../src/shared/liefertage'
import type { Einstellungen, Warenkorb, Wochentag } from '../../src/shared/typen'
import { ausSchluessel, tagSchluessel, wandText, wandzeit } from '../../src/shared/zeit'
import { aboAusfallMail, aboMail, verschicke } from './mail'
import {
  ABOS, BESTELLUNGEN, ladeKontext, schreibeBestellung, storniere, verwaltungsLink, type Umgebung,
} from './bestellung'
import { gleich, hash, istDokId, neuerSchluessel } from './schluessel'
import { SEITEN } from './spiegel'
import { BAECKEREIEN } from './anlegen'
import { darf, mitgliedschaftAus } from '../../src/shared/rechte'
import { meldeFehler } from './protokoll'

// Abos ohne Konto (Phase 5). Angelegt werden sie in bestelle(); hier werden sie ausgeführt
// (regelmäßige Function) und über den Link mit Schlüssel verwaltet. Wie überall: Firestore
// kommt als Parameter, damit tests/emulator/ das mit seiner eigenen Kopie prüfen kann.

function mitAboSchluessel(d: DocumentData, token: unknown): boolean {
  if (typeof token !== 'string' || token.length > 200 || !Array.isArray(d.zugangHashes)) return false
  const h = hash(token)
  return d.zugangHashes.some((x: unknown) => typeof x === 'string' && gleich(x, h))
}

/** Hängt einen neuen Schlüssel an und behält nur die letzten MAX_ABO_SCHLUESSEL. */
const mitNeuemSchluessel = (d: DocumentData, token: string) =>
  [...(Array.isArray(d.zugangHashes) ? d.zugangHashes : []), hash(token)].slice(-MAX_ABO_SCHLUESSEL)

export const kundeAus = (d: DocumentData) => ({
  baeckereiName: String(d.baeckereiName ?? ''), sprache: (d.sprache === 'en' ? 'en' : 'de') as 'de' | 'en',
  kunde: { name: String(d.kunde?.name ?? ''), email: String(d.kunde?.email ?? '') }, wochentag: Number(d.wochentag),
  kontakt: d.kontakt ?? null,
  marke: d.marke ?? null,
})

async function kommende(db: Firestore, id: string, heute: string) {
  // Nur die kommenden: Bis zur Löschfrist hätte ein Abo sonst gut 50 alte Bestellungen bei jedem Aufruf.
  const liste = await db.collection(BESTELLUNGEN).where('aboId', '==', id).where('liefertag', '>=', heute).get()
  return liste.docs
    .map((x) => x.data())
    .filter((x) => x.status !== 'storniert')
    .map((x) => ({ liefertag: String(x.liefertag), nummer: String(x.nummer), status: String(x.status) }))
    .sort((a, b) => a.liefertag.localeCompare(b.liefertag))
}

export async function sieheAbo(db: Firestore, id: unknown, token: unknown, jetzt = new Date()): Promise<AboAnsicht | null> {
  if (!istDokId(id)) return null
  const d = (await db.collection(ABOS).doc(id).get()).data()
  if (!d || !mitAboSchluessel(d, token)) return null
  return {
    baeckereiName: d.baeckereiName, wochentag: d.wochentag as Wochentag, status: d.status as AboStatus,
    pausiertBis: d.pausiertBis ?? null, positionen: d.positionen ?? [], zeit: d.zeit, hinweis: d.hinweis ?? '',
    erinnern: d.erinnern !== false, zahlung: d.zahlung, name: d.kunde?.name ?? '', adresse: d.adresse,
    kommende: await kommende(db, id, tagSchluessel(wandzeit(jetzt))),
  }
}

export type AboErgebnis =
  | { ok: true }
  | { ok: false; grund: 'nicht-gefunden' | 'eingabe-ungueltig' | 'gekuendigt' | 'produkt-fehlt' | 'zeit-ungueltig' | 'unbestaetigt' | 'abo-schon-da' }

/** Der Kalendertag vor einem Liefertag als Schlüssel ("2026-12-05" → "2026-12-04"). */
function tagDavor(tag: string): string {
  const d = ausSchluessel(tag)
  if (!d) return tag
  d.setDate(d.getDate() - 1)
  return tagSchluessel(d)
}

/** Wer ein Abo verwalten will: die Kundschaft mit dem Schlüssel aus einer E-Mail oder ein Mitglied der Bäckerei. */
type AboZugang = { token: unknown } | { uid: string }

async function darfAbo(tx: Transaction, db: Firestore, d: DocumentData, wer: AboZugang): Promise<boolean> {
  if ('token' in wer) return mitAboSchluessel(d, wer.token)
  const b = await tx.get(db.collection(BAECKEREIEN).doc(String(d.baeckereiId)))
  return darf(mitgliedschaftAus(b.data(), wer.uid), 'bestellungen')
}

/**
 * Pausieren (bis einschließlich eines Liefertags), fortsetzen, ändern oder kündigen.
 * Pausieren und Kündigen stornieren schon angelegte Bestellungen, die noch zu ändern sind.
 */
export function aendereAbo(db: Firestore, id: unknown, token: unknown, aktion: unknown, u: Umgebung): Promise<AboErgebnis> {
  return aboAktion(db, id, { token }, aktion, u)
}

/**
 * Dasselbe für die Bäckerei – vor allem für Abos, die sie für Kund:innen ohne E-Mail
 * eingetragen hat: Die haben keinen Link und rufen an, wenn sie auf Urlaub fahren.
 * Gibt es eine E-Mail, bekommt die Kundschaft Bescheid wie sonst auch.
 */
export function aendereAboAlsBaeckerei(db: Firestore, uid: string, id: unknown, aktion: unknown, u: Umgebung): Promise<AboErgebnis> {
  return aboAktion(db, id, { uid }, aktion, u)
}

async function aboAktion(db: Firestore, id: unknown, wer: AboZugang, aktion: unknown, u: Umgebung): Promise<AboErgebnis> {
  if (!istDokId(id)) return { ok: false, grund: 'nicht-gefunden' }
  const a = (typeof aktion === 'object' && aktion !== null ? aktion : {}) as AboAktion
  const jetzt = u.jetzt ?? new Date()
  const ref = db.collection(ABOS).doc(id)

  const ergebnis = await db.runTransaction(async (tx): Promise<AboErgebnis & { storniereBis?: string }> => {
    const d = (await tx.get(ref)).data()
    if (!d || !(await darfAbo(tx, db, d, wer))) return { ok: false, grund: 'nicht-gefunden' }
    // Noch einmal kündigen ist kein Fehler: So lässt sich ein Abbruch beim Stornieren der offenen
    // Bestellungen (unten, nach der Transaktion) mit einem zweiten Klick nachholen.
    if (d.status === 'gekuendigt') return a.art === 'kuendigen' ? { ok: true, storniereBis: '9999-12-31' } : { ok: false, grund: 'gekuendigt' }
    // Ein unbestätigtes Abo lässt sich nur bestätigen oder verwerfen; die Bäckerei bestätigt nie für die Kundschaft.
    if (d.status === 'unbestaetigt' && a.art !== 'bestaetigen' && a.art !== 'kuendigen') return { ok: false, grund: 'unbestaetigt' }
    if (a.art === 'bestaetigen' && 'uid' in wer) return { ok: false, grund: 'eingabe-ungueltig' }
    // Die Adresse der Bäckerei kann sich seit dem Anlegen geändert haben: Links nennen die heutige.
    const slug = (await tx.get(db.collection(SEITEN).doc(String(d.baeckereiId)))).data()?.slug ?? d.slug
    const neuerToken = (u.token ?? neuerSchluessel)()
    const link = `${u.url(String(slug))}/abo/${id}?k=${neuerToken}`
    const k = kundeAus(d)

    const heute = tagSchluessel(wandzeit(jetzt))

    /**
     * Pausieren storniert die schon angelegten Bestellungen bis zum Ende der Pause, `letzterTag` bleibt
     * dabei stehen. Wird die Pause danach verkürzt oder aufgehoben, müssen die stornierten Tage nach dem
     * neuen Ende wieder „fällig“ werden – sonst kommt trotz „läuft wieder“ nichts. Ob der Tag noch
     * bestellbar ist, entscheidet danach wie immer fuehreAboAus.
     */
    const letzterTagNach = async (ab: string): Promise<string> => {
      const alle = (await tx.get(db.collection(BESTELLUNGEN).where('aboId', '==', id))).docs.map((x) => x.data())
      // Ein Tag wird nur wieder fällig, wenn jede Bestellung dafür vom Abo storniert wurde. Gibt es eine
      // offene (sonst käme sie doppelt) oder hat die Kundschaft den Tag selbst storniert, bleibt er, wie er ist.
      const gesperrt = new Set(alle.filter((x) => x.status !== 'storniert' || x.durchAbo !== true).map((x) => String(x.liefertag)))
      const tage = alle
        .filter((x) => x.status === 'storniert' && x.durchAbo === true)
        .map((x) => String(x.liefertag))
        .filter((t) => !gesperrt.has(t) && t > ab && t >= heute && t <= String(d.letzterTag ?? ''))
        .sort()
      return tage.length ? tagDavor(tage[0]) : String(d.letzterTag ?? '')
    }

    if (a.art === 'bestaetigen') {
      if (d.status !== 'unbestaetigt') return { ok: true }
      // Ein Abo pro E-Mail, Bäckerei und Wochentag – auch wenn inzwischen ein anderes bestätigt wurde.
      const andere = await tx.get(db.collection(ABOS).where('baeckereiId', '==', d.baeckereiId).where('kunde.email', '==', d.kunde?.email ?? '').where('wochentag', '==', d.wochentag))
      if (andere.docs.some((x) => x.id !== id && (x.data().status === 'aktiv' || x.data().status === 'pausiert'))) return { ok: false, grund: 'abo-schon-da' }
      tx.update(ref, { status: 'aktiv', verfaelltAm: null, bestaetigtAm: jetzt, zugangHashes: mitNeuemSchluessel(d, neuerToken) })
      verschicke(tx, db, aboMail(k, 'bestaetigt', { link }))
      return { ok: true }
    }
    if (a.art === 'pausieren') {
      const bis = ausSchluessel(a.bis)
      if (!bis || a.bis < heute || a.bis > tagSchluessel(new Date(wandzeit(jetzt).getTime() + 366 * 86_400_000))) {
        return { ok: false, grund: 'eingabe-ungueltig' }
      }
      const letzterTag = await letzterTagNach(a.bis)
      tx.update(ref, { status: 'pausiert', pausiertBis: a.bis, letzterTag, pruefenAb: '', zugangHashes: mitNeuemSchluessel(d, neuerToken) })
      verschicke(tx, db, aboMail(k, 'pausiert', { bis, link }))
      return { ok: true, storniereBis: a.bis }
    }
    if (a.art === 'fortsetzen') {
      const letzterTag = await letzterTagNach('')
      tx.update(ref, { status: 'aktiv', pausiertBis: null, letzterTag, pruefenAb: '', zugangHashes: mitNeuemSchluessel(d, neuerToken) })
      verschicke(tx, db, aboMail(k, 'fortgesetzt', { link }))
      return { ok: true }
    }
    if (a.art === 'kuendigen') {
      tx.update(ref, { status: 'gekuendigt', gekuendigtAm: jetzt })
      verschicke(tx, db, aboMail(k, 'gekuendigt', {}))
      return { ok: true, storniereBis: '9999-12-31' }
    }
    if (a.art === 'aendern') {
      const korb = pruefeKorb(a.korb)
      const hinweis = typeof a.hinweis === 'string' ? a.hinweis.trim() : ''
      if (!korb || typeof a.zeit !== 'string' || hinweis.length > 200) return { ok: false, grund: 'eingabe-ungueltig' }
      const seite = (await tx.get(db.collection(SEITEN).doc(String(d.baeckereiId)))).data() ?? {}
      const e = bereinigeEinstellungen(seite.einstellungen)
      const produkte = new Map<string, { name: string }>((Array.isArray(seite.produkte) ? seite.produkte : []).map((p: DocumentData) => [String(p.id), { name: String(p.name) }]))
      // Was gerade pausiert ist, darf im Abo bleiben (höchstens in der bisherigen Menge): Sonst wäre es
      // für immer weg, nur weil jemand das Lieferfenster ändert. Das Abo liefert es wieder, sobald es da ist.
      const altKorb = pruefeKorb(d.korb) ?? {}
      const alteNamen = new Map<string, string>((Array.isArray(d.positionen) ? d.positionen : []).map((p: DocumentData) => [String(p.id), String(p.name)]))
      if (Object.entries(korb).some(([pid, n]) => !produkte.has(pid) && !(alteNamen.has(pid) && n <= (altKorb[pid] ?? 0)))) {
        return { ok: false, grund: 'produkt-fehlt' }
      }
      if (!e.zeitfenster.includes(a.zeit)) return { ok: false, grund: 'zeit-ungueltig' }
      tx.update(ref, {
        korb, zeit: a.zeit, hinweis, erinnern: a.erinnern !== false,
        positionen: Object.entries(korb).map(([pid, menge]) => ({ id: pid, name: produkte.get(pid)?.name ?? alteNamen.get(pid)!, menge })),
        zugangHashes: mitNeuemSchluessel(d, neuerToken),
      })
      verschicke(tx, db, aboMail(k, 'geaendert', { link }))
      return { ok: true }
    }
    return { ok: false, grund: 'eingabe-ungueltig' }
  })

  // Offene Bestellungen, die das Abo angelegt hat, im betroffenen Zeitraum stornieren – jede in
  // ihrer eigenen Transaktion; was schon geschlossen oder gepackt ist, bleibt (storniere sagt
  // dann „zu-spaet“). Die Bestellung, mit der das Abo entstand, hat ihren eigenen Link.
  // Jedes Storno für sich: Scheitert eines (Konflikt, Zeitüberschreitung), werden die anderen trotzdem
  // storniert. Was übrig bleibt, holt ein zweites Kündigen oder Pausieren nach – beides ist wiederholbar.
  if (ergebnis.ok && ergebnis.storniereBis) {
    const heute = tagSchluessel(wandzeit(jetzt))
    const offen = await db.collection(BESTELLUNGEN).where('aboId', '==', id).where('status', '==', 'neu').get()
    for (const b of offen.docs) {
      if (b.data().ausAbo !== true) continue
      const tag = String(b.data().liefertag)
      // Handelt die Bäckerei, storniert sie als Bäckerei – dann bekommt sie keine Nachricht über ihre eigene Änderung.
      const als = 'uid' in wer ? { uid: wer.uid, wegenAbo: true } : { imAuftragDesAbos: true }
      if (tag < heute || tag > ergebnis.storniereBis) continue
      // Auch die Bäckerei storniert über ein Abo nur, was noch nicht geschlossen ist: Was nach dem
      // Bestellschluss steht, ist womöglich schon gebacken oder heute schon geliefert, ohne dass jemand
      // den Status gesetzt hat. Einzelne Tage kann sie in der Bestellliste weiter selbst stornieren.
      if (wandText(wandzeit(jetzt)) >= String(b.data().bestellschluss)) continue
      try {
        await storniere(db, b.id, als, jetzt, u)
      } catch (f) {
        meldeFehler('Abo: Bestellung nicht storniert', f, { abo: id, bestellung: b.id })
      }
    }
  }
  return ergebnis.ok ? { ok: true } : ergebnis
}

export type AboLauf = 'angelegt' | 'gekuerzt' | 'ausgefallen' | 'geschlossen' | 'pausiert' | 'beendet' | 'nichts'

/**
 * Der nächste bestellbare Liefertag des Abos nach dem zuletzt erledigten, oder undefined.
 * Schließzeiten zählen hier nicht: Fällt der Tag in eine, soll das Abo ihn trotzdem
 * „erledigen“ und Bescheid geben, statt ihn stillschweigend zu überspringen.
 */
function faelligerTag(jetzt: Date, e: Einstellungen, d: DocumentData): Date | undefined {
  return naechsteLiefertage(jetzt, { ...e, geschlossen: [] }, e.vorausTage)
    .find((t) => t.getDay() === d.wochentag && tagSchluessel(t) > String(d.letzterTag ?? ''))
}

/**
 * Ab wann (Wanduhr, "2026-12-05T18:00") das Abo frühestens wieder etwas zu tun hat: wenn sein nächster Tag
 * unter die bestellbaren Liefertage rückt. Das passiert genau dann, wenn der Bestellschluss des Liefertags
 * vergeht, der `vorausTage` Liefertage vor ihm liegt. Bis dahin liest `fuehreAbosAus` das Abo gar nicht.
 * Ändert die Bäckerei später ihre Einstellungen, kann der Wert zu spät liegen – das fängt die nächtliche
 * Vollprüfung (`fuehreAbosAus`, alle).
 */
export function pruefenAbFuer(e: Einstellungen, d: DocumentData, jetzt?: Date): string {
  const letzter = ausSchluessel(String(d.letzterTag ?? ''))
  if (!letzter) return ''
  const tag = new Date(letzter)
  do tag.setDate(tag.getDate() + 1)
  while (tag.getDay() !== Number(d.wochentag))
  // Ist dieser Tag schon verpasst (Bestellschluss vorbei), kommt erst die Woche darauf.
  while (jetzt && bestellschluss(tag, e).getTime() <= jetzt.getTime()) tag.setDate(tag.getDate() + 7)
  const offen = { ...e, geschlossen: [] }
  let davor = 0
  const t = new Date(tag)
  for (let i = 0; i < 62; i++) {
    t.setDate(t.getDate() - 1)
    if (istLiefertag(t, offen) && ++davor === e.vorausTage) return wandText(bestellschluss(t, e))
  }
  return ''
}

/**
 * Legt für ein Abo die nächste fällige Bestellung an: der erste bestellbare Liefertag mit dem
 * Wochentag des Abos nach dem zuletzt erledigten. Was nicht mehr auf dem Zettel steht, fällt
 * weg; ist von etwas zu wenig da, gibt es so viel, wie übrig ist. Bleibt nichts oder ist der
 * Tag voll, fällt die Lieferung diesmal aus (mit E-Mail). Pausierte Tage werden übersprungen.
 */
export async function fuehreAboAus(db: Firestore, id: string, u: Umgebung): Promise<AboLauf> {
  const ref = db.collection(ABOS).doc(id)
  const jetzt = wandzeit(u.jetzt ?? new Date())
  return db.runTransaction(async (tx): Promise<AboLauf> => {
    const d = (await tx.get(ref)).data()
    // Unbestätigte Abos liefern nichts aus, bis jemand den Link in der E-Mail geklickt hat.
    if (!d || (d.status !== 'aktiv' && d.status !== 'pausiert')) return 'nichts'
    const seite = (await tx.get(db.collection(SEITEN).doc(String(d.baeckereiId)))).data()
    if (!seite) return 'nichts'
    const e = bereinigeEinstellungen(seite.einstellungen)
    // Liefert die Bäckerei an diesem Wochentag nicht mehr, käme nie wieder etwas – ohne dass es jemand
    // merkt. Das Abo endet deshalb, und die Kundschaft bekommt Bescheid. Die Löschfrist für gekündigte
    // Abos räumt es später weg. Schon angelegte Bestellungen bleiben und sind in der Verwaltung zu sehen.
    if (!e.liefertage.includes(Number(d.wochentag) as Wochentag)) {
      tx.update(ref, { status: 'gekuendigt', gekuendigtAm: u.jetzt ?? new Date(), gekuendigtVon: 'baeckerei', pausiertBis: null })
      verschicke(tx, db, aboMail(kundeAus(d), 'eingestellt', {}))
      return 'beendet'
    }
    const tag = faelligerTag(jetzt, e, d)
    if (!tag) return 'nichts'
    const tagText = tagSchluessel(tag)

    if (d.status === 'pausiert' && d.pausiertBis && tagText <= String(d.pausiertBis)) {
      tx.update(ref, { letzterTag: tagText, pruefenAb: pruefenAbFuer(e, { ...d, letzterTag: tagText }) })
      return 'pausiert'
    }
    // Ab hier ist die Pause vorbei – auch wenn der Tag geschlossen ist oder ausfällt, sonst bliebe das
    // Abo bis zur nächsten angelegten Bestellung auf „pausiert bis <vergangenes Datum>“.
    const status = d.status === 'pausiert' ? { status: 'aktiv', pausiertBis: null } : {}
    if (istGeschlossen(tag, e)) {
      tx.update(ref, { letzterTag: tagText, pruefenAb: pruefenAbFuer(e, { ...d, letzterTag: tagText }), ...status })
      verschicke(tx, db, aboMail(kundeAus(d), 'geschlossen', { tag }))
      return 'geschlossen'
    }
    const k = await ladeKontext(tx, db, String(d.baeckereiId), tagText)
    if (!k) return 'nichts'

    const gewuenscht: Warenkorb = pruefeKorb(d.korb) ?? {}
    const korb: Warenkorb = {}
    for (const [pid, menge] of Object.entries(gewuenscht)) {
      const p = k.produkte.get(pid)
      if (!p) continue
      const frei = Math.max(0, p.kontingent - (k.stueck[pid] ?? 0))
      if (frei > 0) korb[pid] = Math.min(menge, frei)
    }
    const gekuerzt = Object.entries(gewuenscht).some(([pid, menge]) => (korb[pid] ?? 0) < menge)

    if (Object.keys(korb).length === 0 || (k.e.kapazitaet > 0 && k.bestellungenBisher >= k.e.kapazitaet)) {
      // `letzterAusfall` zeigt die Verwaltung beim Abo an.
      tx.update(ref, { letzterTag: tagText, letzterAusfall: tagText, pruefenAb: pruefenAbFuer(e, { ...d, letzterTag: tagText }), ...status })
      verschicke(tx, db, aboMail(kundeAus(d), 'ausgefallen', { tag }))
      if (!d.kunde?.email && k.melden) {
        verschicke(tx, db, aboAusfallMail(k.melden.an, k.melden.sprache, {
          name: String(d.kunde?.name ?? ''), telefon: String(d.kunde?.telefon ?? ''), adresse: d.adresse, tag,
        }, verwaltungsLink(u, k.slug, tagText)))
      }
      return 'ausgefallen'
    }

    const daten: Lieferdaten = {
      name: d.kunde.name, email: d.kunde.email, telefon: d.kunde.telefon ?? '',
      strasse: d.adresse.strasse, hausnummer: d.adresse.hausnummer, stock: d.adresse.stock ?? '', plz: d.adresse.plz,
      hinweis: d.hinweis ?? '',
      // Gibt es das Lieferfenster oder die Kartenzahlung nicht mehr, nimm das nächstbeste.
      zeit: k.e.zeitfenster.includes(d.zeit) ? d.zeit : k.e.zeitfenster[0],
      zahlung: d.zahlung === 'karte' && k.e.kartenzahlung ? 'karte' : 'bar',
      abo: true, erinnern: d.erinnern !== false,
    }
    const aboToken = (u.token ?? neuerSchluessel)()
    schreibeBestellung(tx, db, k, u, {
      tag, korb, daten, sprache: d.sprache === 'en' ? 'en' : 'de', token: (u.token ?? neuerSchluessel)(),
      abo: { id, token: aboToken, neu: false, gekuerzt },
    })
    tx.update(ref, { letzterTag: tagText, pruefenAb: pruefenAbFuer(e, { ...d, letzterTag: tagText }), zugangHashes: mitNeuemSchluessel(d, aboToken), kontakt: k.kontakt, marke: k.marke, ...status })
    return gekuerzt ? 'gekuerzt' : 'angelegt'
  })
}

/**
 * Die laufenden Abos durchgehen; jedes fällige in seiner eigenen Transaktion. Die Function läuft alle
 * 15 Minuten, und meist ist kein Abo fällig. Deshalb liest sie nur Abos, deren `pruefenAb` vorbei ist
 * (sonst wären es 96 Lesezugriffe je Abo und Tag), und sieht erst ohne Transaktion nach, mit einer
 * gelesenen Seite je Bäckerei statt je Abo. Die Transaktion prüft danach alles noch einmal – die
 * Vorauswahl spart nur Arbeit, sie entscheidet nichts.
 * Einmal in der Nacht (3 Uhr) oder mit `alle` geht sie alle laufenden Abos durch: für Abos ohne
 * `pruefenAb` und für geänderte Einstellungen der Bäckerei.
 */
export async function fuehreAbosAus(db: Firestore, u: Umgebung, alle?: boolean): Promise<Record<AboLauf, number>> {
  const zaehler: Record<AboLauf, number> = { angelegt: 0, gekuerzt: 0, ausgefallen: 0, geschlossen: 0, pausiert: 0, beendet: 0, nichts: 0 }
  const jetzt = wandzeit(u.jetzt ?? new Date())
  const vollpruefung = alle ?? (jetzt.getHours() === 3 && jetzt.getMinutes() < 15)
  const basis = db.collection(ABOS).where('status', 'in', ['aktiv', 'pausiert'])
  const laufend = await (vollpruefung ? basis : basis.where('pruefenAb', '<=', wandText(jetzt))).get()
  const seiten = new Map<string, Promise<Einstellungen | null>>()
  const einstellungenVon = (id: string) => {
    if (!seiten.has(id)) seiten.set(id, db.collection(SEITEN).doc(id).get().then((s) => (s.exists ? bereinigeEinstellungen(s.data()?.einstellungen) : null)))
    return seiten.get(id)!
  }
  for (const a of laufend.docs) {
    try {
      const e = await einstellungenVon(String(a.data().baeckereiId))
      const eingestellt = e && !e.liefertage.includes(Number(a.data().wochentag) as Wochentag)
      if (!e || (!eingestellt && !faelligerTag(jetzt, e, a.data()))) {
        zaehler.nichts++
        // Noch nicht fällig: merken, wann es so weit ist, damit die nächsten Läufe das Abo nicht wieder lesen.
        const ab = e ? pruefenAbFuer(e, a.data(), jetzt) : ''
        if (ab > wandText(jetzt) && ab !== a.data().pruefenAb) await a.ref.update({ pruefenAb: ab })
        continue
      }
      zaehler[await fuehreAboAus(db, a.id, u)]++
    } catch (f) {
      // Ein kaputtes Abo darf die anderen nicht aufhalten.
      meldeFehler('Abo nicht ausgeführt', f, { abo: a.id })
    }
  }
  return zaehler
}
