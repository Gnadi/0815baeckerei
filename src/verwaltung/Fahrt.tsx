import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { Fehler } from '../components/Fehler'
import { useLocale } from '../i18n/useLocale'
import { kartenAdresse, navigationsLink, telefonLink } from '../lib/tour'
import { ladeliste, OHNE_TOUR, teileAuf } from '../lib/touren'
import { lesePuffer, merkeZustellung, mitPuffer, sendePuffer, type Puffer, type ZustellStatus } from '../lib/zustellPuffer'
import { ladeBestellungen, setzeStatus } from '../services/bestellungen'
import { fehlerCode } from '../services/fehlergrund'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import type { VerwalteteBestellung } from '../services/pruefeBestellung'
import { datumLang, euro } from '../shared/format'
import { ausSchluessel, tagSchluessel, wandzeit } from '../shared/zeit'
import { useTourName } from './TourAnsicht'
import { useLagen } from './useLagen'

/** So oft werden ungesendete Zustellungen erneut versucht. */
const NOCHMAL_MS = 20_000
/** Kommt die Seite nach der Navigation wieder nach vorn, wird höchstens so oft neu geladen. */
const FRISCH_MS = 60_000

/**
 * Die Fahransicht fürs Handy: ein Halt nach dem anderen, mit Navigation, Anruf und „Geliefert“. Der Status geht
 * sofort an die Bäckerei und auf die Bestellseite der Kundschaft; ohne Netz wartet er am Gerät (zustellPuffer.ts).
 */
export function Fahrt({ b }: { b: VerwalteteBaeckerei }) {
  const { t } = useTranslation('verwaltung')
  const { t: tc } = useTranslation('common')
  const loc = useLocale()
  const tourName = useTourName(b)
  const [suche, setSuche] = useSearchParams()
  const tagText = ausSchluessel(suche.get('tag')) ? suche.get('tag')! : tagSchluessel(wandzeit(new Date()))
  const tag = ausSchluessel(tagText)!

  const [liste, setListe] = useState<VerwalteteBestellung[] | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  /** Zustellungen, die beim letzten Versuch nicht durchgingen. Erst dann melden – nicht bei jedem Antippen. */
  const [wartend, setWartend] = useState(0)
  const [abgelehnt, setAbgelehnt] = useState(false)
  /** „Später“: Diese Halte kommen ans Ende, in der Reihenfolge, in der sie verschoben wurden. */
  const [spaeter, setSpaeter] = useState<string[]>([])
  /** In der Liste angetippt: dieser Halt kommt als Nächstes. */
  const [gewaehlt, setGewaehlt] = useState<string | null>(null)
  const [letzte, setLetzte] = useState<{ id: string; name: string; vorher: ZustellStatus } | null>(null)

  const anfrage = useRef(0)
  const geladenUm = useRef(0)
  /** Was seit dem Beginn des letzten Ladens angetippt wurde. */
  const seitLaden = useRef<Puffer>({})
  const laden = useCallback(async () => {
    const nr = ++anfrage.current
    // Die Antwort kann älter sein als ein Status, der währenddessen gesendet und aus dem Puffer gestrichen wurde.
    // Ohne diese beiden Stände spränge ein gelieferter Halt kurz wieder auf offen.
    const vorher = lesePuffer(b.id)
    seitLaden.current = {}
    try {
      const neu = await ladeBestellungen(b.id, tagText)
      if (nr !== anfrage.current) return
      geladenUm.current = Date.now()
      setListe(mitPuffer(neu, { ...vorher, ...seitLaden.current, ...lesePuffer(b.id) }))
      setFehler(null)
    } catch (f) {
      // Eine schon geladene Tour bleibt stehen: Mitten im Funkloch ist sie mehr wert als eine Fehlermeldung.
      if (nr === anfrage.current) setFehler(fehlerCode(f))
    }
  }, [b.id, tagText])

  const sendet = useRef(false)
  const senden = useCallback(async () => {
    if (sendet.current) return
    sendet.current = true
    try {
      const r = await sendePuffer(b.id, setzeStatus)
      setWartend(r.offen)
      if (r.abgelehnt.length) {
        // Meist hat die Bäckerei die Bestellung inzwischen storniert: erst den echten Stand holen, dann melden –
        // sonst stünde neben der Meldung noch „geliefert“.
        await laden()
        setAbgelehnt(true)
      }
    } finally { sendet.current = false }
  }, [b.id, laden])

  useEffect(() => {
    setListe(null)
    setSpaeter([])
    setGewaehlt(null)
    setLetzte(null)
    laden()
  }, [laden])

  useEffect(() => {
    senden()
    const wiederDa = () => {
      if (document.visibilityState !== 'visible') return
      senden()
      if (Date.now() - geladenUm.current > FRISCH_MS) laden()
    }
    window.addEventListener('online', wiederDa)
    document.addEventListener('visibilitychange', wiederDa)
    return () => {
      window.removeEventListener('online', wiederDa)
      document.removeEventListener('visibilitychange', wiederDa)
    }
  }, [senden, laden])

  useEffect(() => {
    if (wartend === 0) return
    const takt = setInterval(senden, NOCHMAL_MS)
    return () => clearInterval(takt)
  }, [wartend > 0, senden])

  const setze = (x: VerwalteteBestellung, status: ZustellStatus) => {
    merkeZustellung(b.id, x.id, status)
    seitLaden.current[x.id] = status
    setAbgelehnt(false)
    setListe((l) => l?.map((y) => (y.id === x.id ? { ...y, status } : y)) ?? null)
    senden()
  }
  const geliefert = (x: VerwalteteBestellung) => {
    setLetzte({ id: x.id, name: x.kunde.name, vorher: x.status === 'neu' ? 'neu' : 'gepackt' })
    setGewaehlt(null)
    setze(x, 'geliefert')
  }
  const zurueck = (x: VerwalteteBestellung, status: ZustellStatus) => {
    setLetzte(null)
    setGewaehlt(x.id)
    setze(x, status)
  }

  const zuLiefern = useMemo(() => (liste ?? []).filter((x) => x.status !== 'storniert'), [liste])
  const lagen = useLagen(b, zuLiefern)
  const teile = useMemo(() => teileAuf(zuLiefern, b.touren, lagen.lagen), [zuLiefern, b.touren, lagen])
  const tourId = suche.get('tour')
  const teil = teile.find((x) => (x.tour?.id ?? OHNE_TOUR) === tourId) ?? teile[0]
  const halte = teil?.halte ?? []
  const l = ladeliste(halte)
  const offen = halte.filter((x) => x.status !== 'geliefert')
  const reihe = [...offen.filter((x) => !spaeter.includes(x.id)), ...spaeter.map((id) => offen.find((x) => x.id === id)).filter((x) => x !== undefined)]
  const halt = reihe.find((x) => x.id === gewaehlt) ?? reihe[0]
  const nummer = (x: VerwalteteBestellung) => halte.indexOf(x) + 1
  const rueck = letzte && halte.find((x) => x.id === letzte.id && x.status === 'geliefert')

  return (
    <section className="verwaltung-abschnitt erster fahrt">
      <p className="nebenlink"><Link to={`/verwaltung/bestellungen?tag=${tagText}`}>{t('fahrt.zurueck')}</Link></p>
      <h2>{teil ? tourName(teil) : t('tour.eine')}</h2>
      <p className="feld-hilfe">{datumLang(tag, loc)}</p>

      {teile.length > 1 && (
        <div className="chips" role="group" aria-label={t('fahrt.tourWahl')}>
          {teile.map((x) => {
            const id = x.tour?.id ?? OHNE_TOUR
            return (
              <button key={id} type="button" className={x === teil ? 'aktiv' : ''} aria-pressed={x === teil} onClick={() => { setSuche({ tag: tagText, tour: id }, { replace: true }); setGewaehlt(null); setSpaeter([]); setLetzte(null) }}>
                {tourName(x)}
              </button>
            )
          })}
        </div>
      )}

      {wartend > 0 && <p className="fahrt-wartend" role="status">{t('fahrt.wartend', { count: wartend })}</p>}
      {abgelehnt && <p className="fehlermeldung" role="alert">{t('fahrt.abgelehnt')}</p>}
      <Fehler code={fehler} />
      {fehler && <button type="button" className="knopf klein leise" onClick={laden}>{t('nochmal')}</button>}
      {((liste === null && !fehler) || (liste !== null && lagen.art === 'laden')) && <p className="hand kuli" role="status">{tc('laedt')}</p>}
      {liste !== null && halte.length === 0 && <p>{t('fahrt.leer')}</p>}

      {lagen.art === 'fehler' && halte.length > 0 && <p className="fahrt-wartend" role="status">{t('tour.berechnenFehler')}</p>}
      {/* Erst zeigen, wenn die Route steht: Sonst spränge der erste Halt beim Laden um. */}
      {halte.length > 0 && lagen.art !== 'laden' && (
        <>
          <p className="fahrt-stand">
            <progress max={l.sackerl} value={l.geliefert} aria-label={t('tour.stand', { geliefert: l.geliefert, count: l.sackerl })} />
            <span>{t('tour.stand', { geliefert: l.geliefert, count: l.sackerl })}</span>
          </p>

          <details className="ladeliste" open={l.geliefert === 0}>
            <summary>{t('tour.einladen', { count: l.sackerl })}</summary>
            <ul>{l.gebaeck.map((p) => <li key={p.id}><strong>{p.menge}×</strong> {p.name}</li>)}</ul>
          </details>

          {halt ? (
            <article className="fahrt-halt" aria-label={t('bestellungen.halt', { n: nummer(halt) })}>
              <p className="fahrt-zeile"><span>{t('bestellungen.halt', { n: nummer(halt) })} · {halt.zeit}</span><span>{halt.nummer}</span></p>
              <h3>{halt.adresse.strasse} {halt.adresse.hausnummer}{halt.adresse.stock && `/${halt.adresse.stock}`}</h3>
              <p>{halt.adresse.plz} · {halt.kunde.name}</p>
              {halt.hinweis && <p className="fahrt-hinweis">{halt.hinweis}</p>}
              <ul>{halt.positionen.map((p) => <li key={p.id}>{p.menge}× {p.name}</li>)}</ul>
              <p className="fahrt-betrag">{euro(halt.gesamt, loc)} <small>{t(`bestellungen.zahlung.${halt.zahlung}`)}</small></p>
              <div className="fahrt-knoepfe">
                <a className="knopf leise" href={navigationsLink(kartenAdresse(halt, b.stammdaten.ort))} target="_blank" rel="noreferrer">{t('fahrt.navigation')}</a>
                {halt.kunde.telefon && <a className="knopf leise" href={telefonLink(halt.kunde.telefon)}>{t('fahrt.anrufen')}</a>}
                <button type="button" className="knopf haupt" onClick={() => geliefert(halt)}>{t('fahrt.geliefert')}</button>
                {reihe.length > 1 && (
                  <button type="button" className="link-knopf" onClick={() => { setSpaeter((alt) => [...alt.filter((id) => id !== halt.id), halt.id]); setGewaehlt(null) }}>{t('fahrt.spaeter')}</button>
                )}
              </div>
            </article>
          ) : (
            <div className="fahrt-halt fertig" role="status">
              <h3>{t('fahrt.fertig')}</h3>
              <p>{t('fahrt.kassiert')} {euro(l.bar, loc)} {t('bestellungen.zahlung.bar')}{l.karte > 0 && ` · ${euro(l.karte, loc)} ${t('bestellungen.zahlung.karte')}`}</p>
            </div>
          )}

          {rueck && letzte && (
            <p className="fahrt-rueck" role="status">
              {t('fahrt.zuletzt', { name: letzte.name })} <button type="button" className="link-knopf" onClick={() => zurueck(rueck, letzte.vorher)}>{t('fahrt.rueckgaengig')}</button>
            </p>
          )}

          <h4>{t('fahrt.alleHalte')}</h4>
          <ol className="fahrt-liste">
            {halte.map((x) => (
              <li key={x.id} className={`${x.status === 'geliefert' ? 'erledigt' : ''} ${x === halt ? 'aktiv' : ''}`}>
                <span><strong>{x.adresse.strasse} {x.adresse.hausnummer}{x.adresse.stock && `/${x.adresse.stock}`}</strong><br /><small>{x.zeit} · {x.kunde.name}</small></span>
                {x.status === 'geliefert'
                  ? <button type="button" className="link-knopf" aria-label={t('fahrt.dochNichtVon', { name: x.kunde.name })} onClick={() => zurueck(x, 'gepackt')}>{t('fahrt.dochNicht')}</button>
                  : x !== halt && <button type="button" className="link-knopf" aria-label={t('fahrt.hierherVon', { name: x.kunde.name })} onClick={() => { setGewaehlt(x.id); document.querySelector('.fahrt-stand')?.scrollIntoView() }}>{t('fahrt.hierher')}</button>}
              </li>
            ))}
          </ol>
          <p className="feld-hilfe">{t('bestellungen.tourHinweis')}</p>
        </>
      )}
    </section>
  )
}
