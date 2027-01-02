import { isDeepStrictEqual } from 'node:util'
import type { DocumentData, Firestore } from 'firebase-admin/firestore'
import { bereinigeDauer, hatPlan, planFuer, produkteIm, pruefeDauer, type DauerFehler } from '../../src/shared/dauer'
import { bereinigeFirma, einstellungenFuer, FIRMEN_TAGE, firmenTage } from '../../src/shared/firma'
import { bestellschluss, istGeschlossen, naechsteLiefertage } from '../../src/shared/liefertage'
import { bestellnummer } from '../../src/shared/preise'
import { tagSchluessel, wandText, wandzeit } from '../../src/shared/zeit'
import { BAECKEREIEN } from './anlegen'
import { BESTELLUNGEN, korbAus, mitSchluessel, positionenVon, type Umgebung } from './bestellung'
import { darfFirmen, FIRMEN, firmenBestellId, firmenBestellung, firmenKontext, firmenLink, nurFuerFirmen } from './firmenBestellung'
import { dauerAbweichungMail, dauerBaeckereiMail, dauerMail, verschicke, type DauerAbweichung } from './mail'
import { meldeFehler } from './protokoll'
import { istDokId } from './schluessel'
import { SEITEN } from './spiegel'

// Dauerbestellungen der Firmen: ein Wochenplan je Lieferort. Daraus werden echte Bestellungen, damit Liste, Tour,
// Produktion und Packzettel nichts davon wissen müssen. Statt „Bestellung X anlegen“ gibt es nur einen Schritt, den
// Abgleich: Er vergleicht, was für alle gerade bestellbaren Tage dastehen soll, mit dem, was dasteht. Er darf
// beliebig oft laufen und fängt damit alles auf – neuer Plan, andere Preise, Pause, Schließzeit, weniger Orte.
// Was jemand selbst bestellt, geändert oder storniert hat, fasst er nie an (`ausDauer` ist dann nicht mehr true).

/** Eine Bestellung, die noch ganz dem Plan gehört. */
const gehoertDemPlan = (d: DocumentData | undefined) => d?.status === 'neu' && d.ausDauer === true

export type AbgleichErgebnis = { angelegt: number; geaendert: number; entfernt: number }

/** Bringt die Bestellungen einer Firma für alle noch offenen Liefertage auf den Stand ihres Plans. */
export async function gleicheDauerAb(db: Firestore, id: string, u: Umgebung): Promise<AbgleichErgebnis> {
  const jetzt = u.jetzt ?? new Date()
  const wand = wandzeit(jetzt)
  const ref = db.collection(FIRMEN).doc(id)
  return db.runTransaction(async (tx): Promise<AbgleichErgebnis> => {
    const zaehler = { angelegt: 0, geaendert: 0, entfernt: 0 }
    const roh = (await tx.get(ref)).data()
    if (!roh) return zaehler
    const baeckereiId = String(roh.baeckereiId)
    const [seite, baeckerei, eigenes, liste] = await Promise.all([
      tx.get(db.collection(SEITEN).doc(baeckereiId)),
      tx.get(db.collection(BAECKEREIEN).doc(baeckereiId)),
      tx.get(nurFuerFirmen(db, baeckereiId)),
      tx.get(db.collection(BESTELLUNGEN).where('firmaId', '==', id).where('liefertag', '>=', tagSchluessel(wand))),
    ])
    const k = firmenKontext(baeckereiId, seite.data(), baeckerei.data(), eigenes)
    // Ohne Seite oder Impressum nimmt die Bäckerei gerade nichts an; was schon dasteht, bleibt.
    if (!k?.impressum) return zaehler
    const f = bereinigeFirma(roh)
    const dauer = bereinigeDauer(roh.dauer)
    const e = einstellungenFuer(k.e, f)
    const laeuft = f.aktiv && hatPlan(dauer.plan)
    const tage = laeuft ? firmenTage(wand, k.e, f) : []
    const preise = new Map(f.preise.map((p) => [p.produktId, p]))
    const da = new Map(liste.docs.map((d) => [d.id, d.data()]))
    const soll = new Map<string, ReturnType<typeof firmenBestellung>>()
    const abweichungen: DauerAbweichung[] = []
    const gemeldet = new Set<string>(Array.isArray(roh.dauerGemeldet) ? roh.dauerGemeldet.map(String) : [])
    /** Jede Abweichung nur einmal: Der Abgleich läuft mehrmals am Tag. */
    const melde = (schluessel: string, a: DauerAbweichung) => { if (!gemeldet.has(schluessel)) { gemeldet.add(schluessel); abweichungen.push(a) } }
    const gibtEs = (pid: string) => preise.has(pid) && k.produkte.has(pid)
    const name = (pid: string) => k.produkte.get(pid)?.name ?? dauer.namen[pid] ?? pid

    for (const [i, tag] of tage.entries()) {
      const tagText = tagSchluessel(tag)
      // Die Höchstmenge gilt je Tag über alle Orte. Was fest bestellt ist, geht vor; der Plan teilt sich den Rest.
      const vergeben: Record<string, number> = {}
      const zaehle = (korb: Record<string, number>) => { for (const [pid, n] of Object.entries(korb)) vergeben[pid] = (vergeben[pid] ?? 0) + n }
      for (const d of da.values()) if (d.liefertag === tagText && d.status !== 'storniert' && !gehoertDemPlan(d)) zaehle(korbAus(d.positionen))
      const gewollt: Record<string, number> = {}
      const bekommt: Record<string, number> = {}
      for (const ort of f.orte) {
        const korb = planFuer(dauer, ort.id, tag)
        const bestellId = firmenBestellId(id, ort.id, tagText)
        const alt = da.get(bestellId)
        if (!Object.keys(korb).length || (alt && !gehoertDemPlan(alt))) continue
        const bisher = korbAus(alt?.positionen)
        const alteNamen = positionenVon(alt?.positionen)
        // In der Reihenfolge des Zettels: So steht es auch auf dem Bestellblatt, und der Vergleich unten ist stabil.
        const reihenfolge = [...k.produkte.keys()]
        const positionen = Object.entries(korb).sort(([a], [b]) => reihenfolge.indexOf(a) - reihenfolge.indexOf(b) || a.localeCompare(b)).flatMap(([pid, will]) => {
          const p = preise.get(pid)
          // Nimmt die Bäckerei etwas vom Zettel, behält eine schon angelegte Bestellung ihre Menge wie jede andere auch:
          // „Kipferl für heute aus“ am Zettel soll dem Hotel nicht das Frühstück von morgen kosten.
          const kann = !p ? 0 : gibtEs(pid) ? will : Math.min(will, bisher[pid] ?? 0)
          const menge = Math.max(0, p?.hoechstens == null ? kann : Math.min(kann, p.hoechstens - (vergeben[pid] ?? 0)))
          gewollt[pid] = (gewollt[pid] ?? 0) + will
          bekommt[pid] = (bekommt[pid] ?? 0) + menge
          return menge > 0 ? [{ id: pid, name: k.produkte.get(pid)?.name ?? alteNamen.get(pid)?.name ?? name(pid), preis: p!.preis, menge }] : []
        })
        zaehle(Object.fromEntries(positionen.map((p) => [p.id, p.menge])))
        if (positionen.length) soll.set(bestellId, firmenBestellung(k, id, f, ort, tag, bestellschluss(tag, e), { positionen, hinweis: '', ausDauer: true }))
      }
      // Was fehlt, sagen wir erst vor dem nächsten Liefertag: Bis dahin kommt vieles von selbst wieder.
      if (i === 0) {
        for (const pid of Object.keys(gewollt)) {
          if (bekommt[pid] >= gewollt[pid]) continue
          if (gibtEs(pid)) melde(`knapp:${tagText}:${pid}`, { art: 'knapp', tag, name: name(pid), menge: bekommt[pid], statt: gewollt[pid] })
          else melde(`fehlt:${pid}`, { art: 'fehlt', tag, name: name(pid) })
        }
      }
    }

    // Schließzeiten dagegen so früh wie möglich: Ein Hotel muss sich dann anderswo Frühstück besorgen.
    if (laeuft) {
      for (const tag of naechsteLiefertage(wand, { ...e, geschlossen: [] }, FIRMEN_TAGE)) {
        if (!istGeschlossen(tag, k.e) || !f.orte.some((o) => Object.keys(planFuer(dauer, o.id, tag)).length)) continue
        const t = tagSchluessel(tag)
        const zu = k.e.geschlossen.find((z) => z.von <= t && t <= z.bis)!
        melde(`zu:${zu.von}:${zu.bis}`, { art: 'geschlossen', von: zu.von, bis: zu.bis })
      }
    }

    for (const [bestellId, neu] of soll) {
      const alt = da.get(bestellId)
      if (!alt) {
        tx.set(db.collection(BESTELLUNGEN).doc(bestellId), { ...neu, nummer: bestellnummer(), erstelltAm: jetzt, geaendertAm: null })
        zaehler.angelegt++
      } else if (Object.entries(neu).some(([feld, wert]) => !isDeepStrictEqual(alt[feld], wert))) {
        tx.update(db.collection(BESTELLUNGEN).doc(bestellId), { ...neu, geaendertAm: jetzt })
        zaehler.geaendert++
      }
    }
    for (const [bestellId, d] of da) {
      // Nach dem Bestellschluss ist womöglich schon gebacken: Das bleibt, auch wenn der Plan es nicht mehr will.
      if (soll.has(bestellId) || !gehoertDemPlan(d) || String(d.bestellschluss) <= wandText(wand)) continue
      // Gelöscht statt storniert: Diesen Tag hat nie jemand bestellt, und ein neuer Plan darf ihn wieder anlegen.
      tx.delete(db.collection(BESTELLUNGEN).doc(bestellId))
      zaehler.entfernt++
    }

    if (abweichungen.length) verschicke(tx, db, dauerAbweichungMail({ baeckereiName: k.name, kontakt: k.kontakt, marke: k.marke, firma: f }, abweichungen))
    // Der nächste Tag rückt nach, sobald der Bestellschluss des ersten vorbei ist; vorher gibt es nichts zu tun.
    const dauerAb = laeuft ? (tage[0] ? wandText(bestellschluss(tage[0], e)) : '9999') : null
    // „fehlt“ gilt, bis es das Produkt wieder gibt; der Rest veraltet von selbst.
    const merken = [...gemeldet].filter((s) => !s.startsWith('fehlt:') || !gibtEs(s.slice(6))).slice(-50)
    if (dauerAb !== (roh.dauerAb ?? null) || !isDeepStrictEqual(merken, roh.dauerGemeldet ?? [])) tx.update(ref, { dauerAb, dauerGemeldet: merken })
    return zaehler
  })
}

/**
 * Der Abgleich gleich nach einer Änderung. Scheitert er, ist die Änderung trotzdem gespeichert: `dauerAb: ''` hat
 * sie vorgemerkt, und der nächste Lauf der regelmäßigen Function holt ihn nach.
 */
export async function versucheAbgleich(db: Firestore, id: string, u: Umgebung) {
  try { await gleicheDauerAb(db, id, u) } catch (f) { meldeFehler('Dauerbestellung nicht abgeglichen', f, { firma: id }) }
}

/**
 * Alle Firmen mit Plan, bei denen etwas zu tun ist. Wie bei den Abos liest der Lauf alle 15 Minuten nur, was fällig
 * ist (`dauerAb`), und einmal in der Nacht alle – für geänderte Einstellungen, Schließzeiten und Produkte.
 */
export async function fuehreDauerAus(db: Firestore, u: Umgebung, alle?: boolean): Promise<AbgleichErgebnis> {
  const wand = wandzeit(u.jetzt ?? new Date())
  const vollpruefung = alle ?? (wand.getHours() === 3 && wand.getMinutes() < 15)
  const firmen = db.collection(FIRMEN)
  const faellig = await (vollpruefung ? firmen.where('dauerAb', '>=', '') : firmen.where('dauerAb', '<=', wandText(wand))).get()
  const summe = { angelegt: 0, geaendert: 0, entfernt: 0 }
  for (const f of faellig.docs) {
    try {
      const z = await gleicheDauerAb(db, f.id, u)
      for (const art of ['angelegt', 'geaendert', 'entfernt'] as const) summe[art] += z[art]
    } catch (fehler) {
      // Eine kaputte Firma darf die anderen nicht aufhalten.
      meldeFehler('Dauerbestellung nicht ausgeführt', fehler, { firma: f.id })
    }
  }
  return summe
}

export type DauerErgebnis =
  | { ok: true; art: 'neu' | 'geaendert' | 'beendet' | 'gleich' }
  | { ok: false; grund: DauerFehler | 'nicht-gefunden' | 'nicht-erlaubt' | 'baeckerei-fehlt' | 'nicht-bereit' | 'pausiert'; produkte?: string[] }

/**
 * Speichert den Wochenplan: die Firma mit dem Schlüssel aus ihrem Link, oder die Bäckerei mit dem Recht „firmen“,
 * wenn jemand anruft. Die Firma bekommt den Plan immer per E-Mail; die einzelnen Bestellungen daraus nicht mehr.
 */
export async function speichereDauer(db: Firestore, wer: { schluessel: unknown } | { uid: string }, roh: unknown, u: Umgebung): Promise<DauerErgebnis> {
  const d = (typeof roh === 'object' && roh !== null ? roh : {}) as Record<string, unknown>
  const id = d.id
  if (!istDokId(id)) return { ok: false, grund: 'nicht-gefunden' }
  const jetzt = u.jetzt ?? new Date()
  const ergebnis = await db.runTransaction(async (tx): Promise<DauerErgebnis> => {
    const ref = db.collection(FIRMEN).doc(id)
    const roheFirma = (await tx.get(ref)).data()
    if ('uid' in wer) {
      if (!(await darfFirmen(tx, db, d.baeckereiId, wer.uid))) return { ok: false, grund: 'nicht-erlaubt' }
      if (roheFirma?.baeckereiId !== d.baeckereiId) return { ok: false, grund: 'nicht-gefunden' }
    } else if (!mitSchluessel(roheFirma, wer.schluessel)) return { ok: false, grund: 'nicht-gefunden' }
    const f = bereinigeFirma(roheFirma)
    const baeckereiId = String(roheFirma!.baeckereiId)
    const [seite, baeckerei, eigenes] = await Promise.all([
      tx.get(db.collection(SEITEN).doc(baeckereiId)), tx.get(db.collection(BAECKEREIEN).doc(baeckereiId)), tx.get(nurFuerFirmen(db, baeckereiId)),
    ])
    const k = firmenKontext(baeckereiId, seite.data(), baeckerei.data(), eigenes)
    if (!k) return { ok: false, grund: 'baeckerei-fehlt' }
    if (!k.impressum) return { ok: false, grund: 'nicht-bereit' }
    if (!f.aktiv) return { ok: false, grund: 'pausiert' }

    const bisher = bereinigeDauer(roheFirma!.dauer)
    const geprueft = pruefeDauer(d.dauer, f, bisher.plan)
    if (!geprueft.ok) return geprueft
    const { plan, pause } = geprueft.wert
    if (isDeepStrictEqual(plan, bisher.plan) && isDeepStrictEqual(pause, bisher.pause)) return { ok: true, art: 'gleich' }
    const art = !hatPlan(plan) ? 'beendet' : hatPlan(bisher.plan) ? 'geaendert' : 'neu'
    const namen = Object.fromEntries([...produkteIm(plan)].map((pid) => [pid, k.produkte.get(pid)?.name ?? bisher.namen[pid] ?? pid]))
    const dauer = { plan, pause, namen }
    // '' liegt vor jeder Uhrzeit: Bis der Abgleich durch ist, gilt die Firma als fällig.
    tx.update(ref, { dauer: { ...dauer, geaendertAm: jetzt, geaendertVon: 'uid' in wer ? wer.uid : null }, dauerAb: '' })
    const post = { baeckereiName: k.name, kontakt: k.kontakt, marke: k.marke, firma: f }
    verschicke(tx, db, dauerMail(post, art, dauer, 'uid' in wer ? null : firmenLink(u, k.slug, id, String(wer.schluessel))))
    if (!('uid' in wer) && k.melden) verschicke(tx, db, dauerBaeckereiMail(k.melden.an, k.melden.sprache, f, art, dauer, `${u.url(k.slug)}/verwaltung/firmen`))
    return { ok: true, art }
  })
  if (ergebnis.ok && ergebnis.art !== 'gleich') await versucheAbgleich(db, id, u)
  return ergebnis
}
