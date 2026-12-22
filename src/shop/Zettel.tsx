import { AnimatePresence, m } from 'motion/react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Abriss } from '../components/Abriss'
import { Ablauf } from '../components/Ablauf'
import { AppHinweis, OfflineHinweis } from '../components/AppHinweis'
import { Bestellliste } from '../components/Bestellliste'
import { KrakelFilter } from '../components/Gebaeck'
import { LiefertagReiter } from '../components/LiefertagReiter'
import { Lieferung } from '../components/Lieferung'
import { Kanaele } from '../components/Kanaele'
import { Briefmarke } from '../components/Marke'
import { Plaetze } from '../components/Plaetze'
import { Anzeigeleiste } from '../components/Anzeigeleiste'
import { sanft, springeZu } from '../lib/bewegung'
import { Stempel } from '../components/Stempel'
import { Zahl } from '../components/Zahl'
import { ZEITPUNKTE, Zeitmaschine } from '../components/Zeitmaschine'
import { LEERE_BELEGUNG, type BestellEingabe, type Belegung } from '../shared/bestellung'
import { useLocale } from '../i18n/useFormat'
import { datumKurz, datumLang, euro, restzeit, tagMonat, uhr, wochentag, wochentagKurz } from '../shared/format'
import { leereLieferdaten, liesGemerkt, merke, vergiss, type Lieferdaten } from '../lib/lieferdaten'
import { liesEntwurf, merkeEntwurf } from '../lib/entwurf'
import { kontaktVollstaendig } from '../shared/neueBaeckerei'
import { adresseVon, plattformUrl } from '../lib/ziel'
import { BETREIBER } from '../config/betreiber'
import { backbeginn, bestellschluss, kommendeSchliesszeiten, lieferzeit, naechsteLiefertage, tagesStand, type Phase } from '../shared/liefertage'
import { bestellnummer, summen } from '../shared/preise'
import type { BaeckereiSeite, Warenkorb } from '../shared/typen'
import { ausSchluessel, tagSchluessel, wandzeit } from '../shared/zeit'

/**
 * Die Wiener Wanduhr, wie in den Functions: Liefertage und Bestellschluss gelten in Wien, auch
 * wenn das Handy auf einer anderen Zeitzone steht (Urlaub, falsch eingestellt). Sonst böte der
 * Zettel Tage an, die der Server ablehnt.
 */

/** 24 Zufallsbytes als base64url (32 Zeichen) – siehe `anfrage` in BestellEingabe. */
function neuerAnfrageSchluessel(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_')
}
function useJetzt(intervallMs = 30_000) {
  const [jetzt, setJetzt] = useState(() => wandzeit(new Date()))
  useEffect(() => {
    const t = setInterval(() => setJetzt(wandzeit(new Date())), intervallMs)
    return () => clearInterval(t)
  }, [intervallMs])
  return jetzt
}

type Stand =
  | { art: 'zettel' }
  | { art: 'abgegeben'; nummer: string; korb: Warenkorb; daten: Lieferdaten; liefertag: Date; link?: string }

/** Was die Function `bestellen` zurückgibt; ohne sie (Demo) bleibt alles im Browser. */
export interface Bestaetigt {
  id: string
  nummer: string
  schluessel: string
  abo?: { id: string; schluessel: string } | null
}

interface Props {
  b: BaeckereiSeite
  /** Was für einen Liefertag schon vergeben ist (Demo: sofort, sonst aus Firestore). */
  belegung: (liefertag: Date, jetzt: Date) => Belegung | Promise<Belegung>
  /** Schickt die Bestellung ab. Fehlt sie, ist es die Demo: nichts verlässt den Browser. */
  bestellen?: (eingabe: BestellEingabe) => Promise<Bestaetigt>
  /** Fehlercode einer abgelehnten Bestellung (siehe services/fehlergrund.ts). */
  fehlerCode?: (fehler: unknown) => string
  /** Demo: Zeitmaschine zeigen, „wie letztes Mal“ vorbelegen. */
  demo: boolean
  letztesMalDemo?: Warenkorb
  /** „Wieder bestellen“ aus der Bestätigungs-E-Mail: Korb und Lieferdaten einer früheren Bestellung. */
  wieder?: { korb: Warenkorb; daten: Partial<Lieferdaten> }
}

export function Zettel({ b, belegung, bestellen, fehlerCode, demo, letztesMalDemo, wieder }: Props) {
  const { t } = useTranslation('shop')
  const { t: tc } = useTranslation('common')
  const loc = useLocale()
  const e = b.einstellungen

  const echt = useJetzt()
  const [zeitId, setZeitId] = useState('jetzt')
  const jetzt = (demo && ZEITPUNKTE.find((z) => z.id === zeitId)?.zeit(echt, e)) || echt

  // Ein Entwurf aus diesem Tab (Impressum geöffnet und zurück). Nicht in der Demo und nicht, wenn
  // „Wieder bestellen“ einen Korb mitbringt – der ist dann gewollt.
  const [entwurf] = useState(() => (demo || wieder ? null : liesEntwurf(b.slug)))

  const tage = useMemo(() => naechsteLiefertage(jetzt, e), [jetzt, e])
  const stand0 = tagesStand(jetzt, e)
  // Der gewählte Tag als Datum, nicht als Platz in der Liste: Läuft während des Ausfüllens ein
  // Bestellschluss ab, rutschen die Reiter nach – mit einem Index wäre dann still ein anderer Tag gewählt.
  const [tagWahl, setTagWahl] = useState<string | null>(() => entwurf?.tag ?? null)
  const gefunden = tagWahl ? tage.findIndex((d) => tagSchluessel(d) === tagWahl) : 0
  const tagIndex = Math.max(0, gefunden)
  /** Der gewählte Tag ist nicht mehr bestellbar; der Zettel gilt jetzt für den nächsten. */
  const tagWeg = tagWahl !== null && gefunden === -1 && tage.length > 0
  const liefertag = tage[Math.min(tagIndex, tage.length - 1)] as Date | undefined
  // Wurde schon einmal abgegeben, während der Tag weg war, steht hier der alte Tag – der Hinweis bleibt,
  // und erst der nächste Klick gibt für den neuen Tag ab.
  const [verschoben, setVerschoben] = useState<string | null>(null)
  const alterTag = tagWeg ? tagWahl : verschoben
  // Die Phase gilt für den ersten Reiter; spätere Liefertage sind einfach offen.
  const phase: Phase = tagIndex === 0 && stand0 ? stand0.phase : 'offen'
  const vorbestellt = tagIndex > 0

  const gemerkt = useMemo(() => (demo ? null : liesGemerkt(b.slug)), [demo, b.slug])
  const letztesMal = gemerkt?.korb ?? letztesMalDemo ?? null
  // Aus „Wieder bestellen“ nur, was noch auf dem Zettel steht; Lieferfenster und Kartenzahlung
  // nur, wenn es sie noch gibt. Mengen prüft wie immer der Server.
  const [korb, setKorb] = useState<Warenkorb>(() =>
    Object.fromEntries(Object.entries(wieder?.korb ?? entwurf?.korb ?? {}).filter(([id]) => b.produkte.some((p) => p.id === id))))
  const [daten, setDaten] = useState<Lieferdaten>(() => {
    const w = wieder?.daten ?? entwurf?.daten ?? {}
    return {
      ...leereLieferdaten(e), ...gemerkt?.daten, ...w,
      zeit: w.zeit && e.zeitfenster.includes(w.zeit) ? w.zeit : (gemerkt?.daten?.zeit ?? leereLieferdaten(e).zeit),
      zahlung: w.zahlung === 'karte' && !e.kartenzahlung ? 'bar' : (w.zahlung ?? gemerkt?.daten?.zahlung ?? 'bar'),
    }
  })
  const [wiederHinweis, setWiederHinweis] = useState(!!wieder)
  // Nicht vorausgewählt (§ 165 Abs. 3 TKG): Gemerkt wird nur, wer es einmal selbst angehakt hat.
  const [merken, setMerken] = useState(!!gemerkt?.daten)
  const [vergessen, setVergessen] = useState(false)
  const adresseVergessen = () => {
    vergiss(b.slug)
    setMerken(false)
    setVergessen(true)
    setDaten(leereLieferdaten(e))
  }
  const [stand, setStand] = useState<Stand>(() => {
    const a = entwurf?.abgegeben
    const tag = a && ausSchluessel(a.liefertag)
    return a && tag
      ? { art: 'abgegeben', nummer: a.nummer, korb: a.korb, daten: { ...leereLieferdaten(e), ...a.daten }, liefertag: tag, link: a.link }
      : { art: 'zettel' }
  })

  // Den Entwurf bei jeder Änderung merken, auch den Abriss (siehe lib/entwurf.ts).
  useEffect(() => {
    if (demo) return
    merkeEntwurf(b.slug, {
      korb, daten, tag: tagWahl,
      abgegeben: stand.art === 'abgegeben'
        ? { nummer: stand.nummer, korb: stand.korb, daten: stand.daten, liefertag: tagSchluessel(stand.liefertag), link: stand.link }
        : undefined,
    })
  }, [demo, b.slug, korb, daten, tagWahl, stand])
  const [hinweis, setHinweis] = useState(false)
  const [sendet, setSendet] = useState(false)
  const [abgelehnt, setAbgelehnt] = useState<string | null>(null)
  const [beleg, setBeleg] = useState<Belegung>(LEERE_BELEGUNG)
  const [neuLaden, setNeuLaden] = useState(0)

  // Die Belegung des gewählten Liefertags; in der Demo hängt sie an der Zeitmaschine.
  const tagText = liefertag ? tagSchluessel(liefertag) : ''
  const demoZeit = demo ? jetzt.getTime() : 0
  useEffect(() => {
    if (!liefertag) return
    let aktiv = true
    Promise.resolve(belegung(liefertag, jetzt))
      .then((x) => { if (aktiv) setBeleg(x) })
      .catch((f: unknown) => console.error('Belegung nicht geladen', f))
    return () => { aktiv = false }
    // liefertag und jetzt stecken in tagText und demoZeit; neu laden nach einer Ablehnung.
    // `belegung` fehlt absichtlich: ShopSeite erzeugt sie bei jedem Rendern neu, für dieselbe
    // Bäckerei liefert sie aber dasselbe – sonst würde sie endlos neu laden.
  }, [tagText, demoZeit, neuLaden])

  const setzeMenge = (id: string, menge: number) =>
    setKorb((k) => {
      const neu = { ...k }
      if (menge <= 0) delete neu[id]
      else neu[id] = menge
      return neu
    })
  const setze = <K extends keyof Lieferdaten>(k: K, v: Lieferdaten[K]) => setDaten((d) => ({ ...d, [k]: v }))

  const s = summen(korb, b.produkte, e)
  // Schlüssel der letzten Anfrage samt ihrem Inhalt: Kommt die Antwort nicht an (Funkloch) und
  // schickt jemand denselben Zettel noch einmal, erkennt der Server die erste Bestellung wieder,
  // statt eine zweite anzulegen. Ändert sich etwas am Zettel, gibt es einen neuen Schlüssel.
  const letzteAnfrage = useRef<{ inhalt: string; schluessel: string } | null>(null)
  const anfrageFuer = (eingabe: Omit<BestellEingabe, 'anfrage'>) => {
    const inhalt = JSON.stringify(eingabe)
    if (letzteAnfrage.current?.inhalt !== inhalt) letzteAnfrage.current = { inhalt, schluessel: neuerAnfrageSchluessel() }
    return letzteAnfrage.current.schluessel
  }

  /** Leerer Korb: Hinweis zeigen (wird angesagt) und den Fokus auf „Was darf's sein?“ setzen. */
  const zeigeLeerHinweis = () => {
    setHinweis(true)
    springeZu(document.getElementById('was-titel'))
  }

  const abgeben = async (ev: FormEvent) => {
    ev.preventDefault()
    if (!liefertag || sendet) return
    if (tagWeg && tagWahl) {
      setVerschoben(tagWahl)
      setTagWahl(tagSchluessel(liefertag))
      return
    }
    if (s.stueck === 0) {
      zeigeLeerHinweis()
      return
    }
    setAbgelehnt(null)
    if (!bestellen) {
      setStand({ art: 'abgegeben', nummer: bestellnummer(), korb, daten, liefertag })
      window.scrollTo({ top: 0, behavior: sanft() })
      return
    }
    setSendet(true)
    try {
      const sprache = loc.startsWith('en') ? 'en' : 'de'
      const eingabe = { slug: b.slug, liefertag: tagSchluessel(liefertag), korb, daten, sprache } as const
      const ok = await bestellen({ ...eingabe, anfrage: anfrageFuer(eingabe) })
      letzteAnfrage.current = null
      setTagWahl(null)
      setVerschoben(null)
      merke(b.slug, korb, merken ? daten : null)
      setStand({ art: 'abgegeben', nummer: ok.nummer, korb, daten, liefertag, link: `/bestellung/${ok.id}?k=${encodeURIComponent(ok.schluessel)}` })
      setNeuLaden((n) => n + 1)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (f) {
      setAbgelehnt(fehlerCode ? fehlerCode(f) : 'unbekannt')
      setNeuLaden((n) => n + 1)
    } finally {
      setSendet(false)
    }
  }

  const neu = () => {
    setTagWahl(null)
    setVerschoben(null)
    setKorb({})
    setDaten((d) => ({ ...d, abo: false, hinweis: '' }))
    setStand({ art: 'zettel' })
  }

  const fuss = (
    <footer className="fuss">
      <p><strong>{b.name}</strong> · {b.ort}</p>
      <Kanaele kanaele={b.kanaele} />
      <p className="kleingedruckt">
        <Trans t={t} i18nKey="fuss.plattform" components={{ a: <a href={typeof window === 'undefined' ? '/' : plattformUrl(window.location)} /> }} />
      </p>
      <p className="kleingedruckt">
        <Link to="/impressum">{t('impressum.link')}</Link> · <Link to="/datenschutz">{t('fuss.datenschutz')}</Link>
        {/* Meldeweg für rechtswidrige Inhalte (Art. 16 DSA): an die Betreiberin von Semmelpost, nicht an die Bäckerei. */}
        {BETREIBER.email && (
          <> · <a href={`mailto:${BETREIBER.email}?subject=${encodeURIComponent(t('fuss.meldenBetreff', { adresse: adresseVon(b.slug) }))}`}>{t('fuss.melden')}</a></>
        )}
        {!demo && <> · <Link to="/verwaltung">{t('fuss.verwaltung')}</Link></>}
      </p>
      {demo && <Zeitmaschine aktiv={zeitId} waehle={(id) => { setZeitId(id); setTagWahl(null) }} />}
    </footer>
  )

  // Ohne vollständiges Impressum nimmt der Server keine Bestellung an (functions/src/bestellung.ts):
  // Die Kundschaft muss wissen, bei wem sie kauft. Der Zettel bleibt dann zu wie beim Einrichten.
  const impressumFehlt = !demo && !kontaktVollstaendig(b.kontakt)
  if (!liefertag || b.produkte.length === 0 || impressumFehlt) {
    return (
      <>
        <main className="tisch">
          <section className="zettel zettel-leer">
            <Briefmarke className="leer-marke" />
            <h1>{b.name}</h1>
            <p className="unterzeile">{b.produkte.length === 0 || impressumFehlt ? t('einrichten') : t('keineTage')}</p>
          </section>
        </main>
        <Anzeigeleiste />
        {fuss}
      </>
    )
  }

  const schluss = bestellschluss(liefertag, e)
  const rest = restzeit(jetzt, schluss)
  const restText = rest.tage > 0
    ? t('rest.tage', { count: rest.tage, stunden: rest.stunden })
    : rest.stunden > 0 ? t('rest.stunden', rest) : t('rest.minuten', rest)
  const tagName = wochentag(liefertag, loc)

  const notiz = (() => {
    if (vorbestellt) return t('notiz.voraus', { tag: datumKurz(liefertag, loc) })
    switch (phase) {
      case 'offen': return b.gruss
      case 'zu': return t('notiz.zu', { tag: datumKurz(liefertag, loc) })
      case 'backstube': return t('notiz.backstube', { uhr: uhr(backbeginn(stand0!.liefertag, e), loc), prozent: Math.round(stand0!.fortschritt * 100) })
      case 'unterwegs': return t('notiz.unterwegs')
      case 'danke': return t('notiz.danke')
    }
  })()

  const benutzteAllergene = [...new Set(b.produkte.flatMap((p) => p.allergene))].sort()
  const { beginn, ende } = lieferzeit(liefertag, e)
  const liefertageText = [...e.liefertage]
    .sort((x, y) => ((x + 6) % 7) - ((y + 6) % 7))
    .map((w) => { const d = new Date(2026, 10, 1 + w); return wochentagKurz(d, loc) })
    .join(', ')
  const zu = kommendeSchliesszeiten(jetzt, e)
    .map((z) => {
      const von = tagMonat(ausSchluessel(z.von)!, loc)
      return z.von === z.bis ? von : `${von}–${tagMonat(ausSchluessel(z.bis)!, loc)}`
    })
    .join(', ')

  return (
    <>
      <KrakelFilter />
      <OfflineHinweis />

      <main className="tisch">
        {stand.art === 'zettel' && tage.length > 1 && (
          <LiefertagReiter tage={tage} gewaehlt={tagIndex} waehle={(i) => { setTagWahl(tagSchluessel(tage[i])); setVerschoben(null); setHinweis(false) }} />
        )}
        <AnimatePresence mode="wait" initial={false}>
          {stand.art === 'zettel' ? (
            <m.form
              key="zettel"
              className="zettel"
              onSubmit={abgeben}
              initial={{ opacity: 0, y: 30, rotate: 0.6 }}
              animate={{ opacity: 1, y: 0, rotate: -0.4 }}
              exit={{ opacity: 0, y: 260, rotate: 8, scaleY: 0.4, transition: { duration: 0.6, ease: [0.5, 0, 0.8, 0.4] } }}
              transition={{ type: 'spring', stiffness: 70, damping: 16 }}
            >
              <span className="klebestreifen links" aria-hidden />
              <span className="klebestreifen rechts" aria-hidden />

              <header className="zettel-kopf">
                <div className="kopf-zeile">
                  <div className="marke">
                    <Briefmarke className="marke-zeichen" />
                    <span lang={b.sprache}>{b.name}</span>
                  </div>
                  <div className="ausgabe">
                    <span>{t('kopf.zettel')}</span>
                    <strong>{datumKurz(liefertag, loc)}</strong>
                  </div>
                  <a href="#anzeige" className="schrift-link nicht-drucken" onClick={(ev) => { ev.preventDefault(); springeZu(document.getElementById('anzeige'), 'center') }}>
                    {t('kopf.schrift')}
                  </a>
                </div>

                <h1>{vorbestellt || phase === 'offen' ? t('titel.offen', { tag: tagName }) : t(`titel.${phase}`)}</h1>
                <p className="unterzeile">
                  <Trans t={t} i18nKey="unterzeile" values={{ name: b.name, tag: datumLang(liefertag, loc) }} components={{ b: <strong /> }} />
                </p>

                {!vorbestellt && phase !== 'offen' && phase !== 'danke' && stand0 && (
                  <Stempel className="phasen-stempel" drehung={-7}>{t('stempelZu', { tag: datumKurz(stand0.liefertag, loc) })}</Stempel>
                )}

                <m.p key={`${phase}-${tagIndex}`} lang={b.sprache} className="notiz hand" initial={{ opacity: 0, clipPath: 'inset(0 100% 0 0)' }} animate={{ opacity: 1, clipPath: 'inset(0 0% 0 0)' }} transition={{ duration: 1.2, ease: 'easeOut', delay: 0.3 }}>
                  {notiz}
                  <span className="unterschrift">– {b.unterschrift}</span>
                </m.p>

                {tagIndex === 0 && stand0 && <Ablauf stand={stand0} e={e} />}
                <p className="schluss">
                  <Trans t={t} i18nKey="schluss" values={{ wann: `${datumKurz(schluss, loc)}, ${uhr(schluss, loc)}` }} components={{ b: <strong /> }} />
                  <span className="hand kuli"> {restText}</span>
                </p>
              </header>

              <section id="was" className="abschnitt-zettel">
                <div className="abschnitt-kopf">
                  <h2 id="was-titel" tabIndex={-1}><span className="nr">1</span> {t('was.titel')}</h2>
                  {letztesMal && Object.keys(letztesMal).length > 0 && (
                    <button type="button" className="letzte-woche" onClick={() => { setKorb(letztesMal); setHinweis(false) }}>
                      <span className="hand">{t('was.letztesMal')}</span>
                      <small>{Object.entries(letztesMal).map(([id, n]) => `${n}× ${b.produkte.find((p) => p.id === id)?.name ?? id}`).join(', ')}</small>
                    </button>
                  )}
                </div>
                {wiederHinweis && (
                  <p className="hand kuli hinweis" role="status">
                    {t('wieder.hinweis')} <button type="button" className="link-knopf" onClick={() => setWiederHinweis(false)}>{t('wieder.ok')}</button>
                  </p>
                )}
                <AnimatePresence>
                  {hinweis && s.stueck === 0 && (
                    <m.p className="hand kuli hinweis" role="alert" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                      {t('was.leer')}
                    </m.p>
                  )}
                </AnimatePresence>
                <Bestellliste sprache={b.sprache} produkte={b.produkte} korb={korb} vergeben={beleg.stueck} setzeMenge={(id, n) => { setzeMenge(id, n); setHinweis(false) }} />
              </section>

              {/* Ohne Begrenzung (kapazitaet 0) oder wenn die Bäckerei sie nicht zeigen will, gibt es keine Plätze. */}
              {e.kapazitaet > 0 && e.plaetzeZeigen !== false && (
                <section className="abschnitt-zettel">
                  <div className="abschnitt-kopf">
                    <h2>{t('plaetze.titel')}</h2>
                    <p className="randnotiz hand">{t('plaetze.randnotiz')}</p>
                  </div>
                  <Plaetze kapazitaet={e.kapazitaet} vergeben={beleg.bestellungen} eigenes={s.stueck > 0} />
                </section>
              )}

              <section className="abschnitt-zettel">
                <div className="abschnitt-kopf">
                  <h2><span className="nr">2</span> {t('wohin.titel')}</h2>
                </div>
                <Lieferung d={daten} setze={setze} e={e} wochentag={tagName} merken={merken} setzeMerken={setMerken} vergessen={gemerkt?.daten && !vergessen ? adresseVergessen : undefined} />
              </section>

              <section className="abschnitt-zettel rechnung">
                <dl>
                  <dt>{t('rechnung.gebaeck')}</dt><dd><Zahl wert={s.zwischensumme} /></dd>
                  <dt>{t('rechnung.zustellung')} {s.stueck > 0 && e.gratisAb !== null && s.zwischensumme < e.gratisAb && <em>{t('rechnung.gratisAb', { betrag: euro(e.gratisAb, loc) })}</em>}</dt>
                  <dd>{s.stueck > 0 && s.lieferung === 0 ? t('rechnung.gratis') : <Zahl wert={s.lieferung} />}</dd>
                  <dt className="gesamt">{t('rechnung.gesamt')}</dt><dd className="gesamt hand kuli"><Zahl wert={s.gesamt} /></dd>
                </dl>
                {alterTag && ausSchluessel(alterTag) && (
                  <p className="fehlermeldung" role="alert">
                    {t('tagWeg', { alt: datumKurz(ausSchluessel(alterTag)!, loc), neu: datumKurz(liefertag, loc) })}
                  </p>
                )}
                {/* Bestellknopf nach § 8 Abs. 2 FAGG / § 312j BGB: eindeutig „zahlungspflichtig“ (docs/RECHT.md). */}
                <p className="kleingedruckt">{t('rechnung.hinweis', { baeckerei: b.name })}</p>
                {/* Der leere Korb wird vor der Prüfung der Pflichtfelder abgefangen: Sonst erfährt man erst nach dem
                    Ausfüllen der ganzen Adresse, dass noch gar nichts ausgesucht ist. */}
                <m.button type="submit" id="abgeben-ziel" className="abgeben" whileTap={{ scale: 0.97 }} disabled={sendet} aria-busy={sendet}
                  onClick={(ev) => { if (s.stueck === 0 && !(tagWeg && tagWahl)) { ev.preventDefault(); zeigeLeerHinweis() } }}>
                  {sendet ? t('rechnung.sendet') : t('rechnung.abgeben')}
                  <small>{t('rechnung.fuer', { tag: datumKurz(liefertag, loc) })}</small>
                </m.button>
                {abgelehnt && (
                  <p className="fehlermeldung" role="alert">{t(`abgelehnt.${abgelehnt}`, { defaultValue: t('abgelehnt.unbekannt') })}</p>
                )}
                {demo && <p className="kleingedruckt">{t('rechnung.demo')}</p>}
              </section>
              <div className="perforation" aria-hidden />
            </m.form>
          ) : (
            <Abriss key="abriss" b={b} nummer={stand.nummer} korb={stand.korb} daten={stand.daten} liefertag={stand.liefertag} demo={demo} link={stand.link} neu={neu} />
          )}
        </AnimatePresence>

        <div className="beiblaetter">
          <AppHinweis />
          <section className="blatt gebiet">
            <h2>{t('gebiet.titel')}</h2>
            <dl className="gebiet-daten">
              {e.liefergebiet.plz.length > 0 && (<><dt>{t('gebiet.plz')}</dt><dd>{e.liefergebiet.plz.join(', ')}</dd></>)}
              {e.liefergebiet.strassen.length > 0 && (<><dt>{t('gebiet.strassen')}</dt><dd>{e.liefergebiet.strassen.join(', ')}</dd></>)}
              <dt>{t('gebiet.zeiten')}</dt>
              <dd>{t('gebiet.zeitenWert', { tage: liefertageText, von: uhr(beginn, loc), bis: uhr(ende, loc) })}</dd>
              {zu && (<><dt>{t('gebiet.geschlossen')}</dt><dd>{zu}</dd></>)}
            </dl>
          </section>

          {b.ueberUns && (
            <section className="blatt wer" lang={b.sprache}>
              <Briefmarke className="wer-marke" />
              <div>
                <h2>{t('wer.titel')}</h2>
                <p>{b.ueberUns}</p>
                <p className="hand kuli">– {b.unterschrift}</p>
              </div>
            </section>
          )}

          <section className="blatt fragen">
            <h2>{t('fragen.titel')}</h2>
            <details>
              <summary>{t('fragen.nichtDa')}</summary>
              <p>{t('fragen.nichtDaAntwort')}</p>
            </details>
            {benutzteAllergene.length > 0 && (
              <details id="allergene">
                <summary>{t('fragen.allergene')}</summary>
                <p>{t('fragen.allergeneAntwort')}</p>
                <ul className="allergen-liste">
                  {benutzteAllergene.map((a) => <li key={a}><strong>{a}</strong> {tc(`allergene.${a}`)}</li>)}
                </ul>
              </details>
            )}
            <details>
              <summary>{t('fragen.abo')}</summary>
              <p>{t('fragen.aboAntwort')}</p>
            </details>
            <details>
              <summary>{t('fragen.ablauf')}</summary>
              <p>{t('fragen.ablaufAntwort', { baeckerei: b.name })}</p>
            </details>
            <details>
              <summary>{t('fragen.zahlen')}</summary>
              <p>{e.kartenzahlung ? t('fragen.zahlenKarte') : t('fragen.zahlenBar')}</p>
            </details>
          </section>
        </div>
      </main>

      <Anzeigeleiste />
      {fuss}

      <AnimatePresence>
        {stand.art === 'zettel' && s.stueck > 0 && (
          <m.a
            href="#abgeben-ziel"
            className="leiste"
            onClick={(ev) => { ev.preventDefault(); springeZu(document.getElementById('abgeben-ziel'), 'center') }}
            initial={{ y: 100 }}
            animate={{ y: 0 }}
            exit={{ y: 100 }}
            transition={{ type: 'spring', stiffness: 300, damping: 28 }}
          >
            <span>{t('leiste.stueck', { count: s.stueck })} · <Zahl wert={s.gesamt} /></span>
            <strong>{t('leiste.weiter')}</strong>
          </m.a>
        )}
      </AnimatePresence>
    </>
  )
}
