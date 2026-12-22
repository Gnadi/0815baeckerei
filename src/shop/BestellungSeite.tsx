import { useFokusNachWechsel } from '../lib/fokus'
import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { Bestellliste } from '../components/Bestellliste'
import { Haken } from '../components/Kreis'
import { Stempel } from '../components/Stempel'
import { Lieferfenster, NichtAufDemZettel } from './AendernTeile'
import { useLocale } from '../i18n/useFormat'
import { Seitenblatt } from '../konto/Seitenblatt'
import { linkSchluessel } from '../lib/linkSchluessel'
import { istNichtGefunden, LadeFehler } from './LadeFehler'
import { ladeBaeckereiSeite } from '../services/baeckereien'
import { bestellungAendern, bestellungAnsehen, bestellungStornieren, ladeBelegung } from '../services/bestellungen'
import { fehlerCode } from '../services/fehlergrund'
import type { BestellAnsicht, Belegung } from '../shared/bestellung'
import type { BaeckereiSeite, Warenkorb } from '../shared/typen'
import { datumKurz, datumLang, euro, uhr } from '../shared/format'
import { ausSchluessel } from '../shared/zeit'
import { LINK_PERSONENDATEN_TAGE } from '../shared/fristen'

/** "2026-11-27T18:00" (Wanduhr der Bäckerei) als lokales Datum für die Anzeige. */
function ausWandText(s: string): Date | null {
  const tag = ausSchluessel(s.slice(0, 10))
  const [h, m] = s.slice(11).split(':').map(Number)
  if (!tag || !Number.isFinite(h) || !Number.isFinite(m)) return null
  tag.setHours(h, m)
  return tag
}

/**
 * Die Seite hinter dem Link in der Bestätigungs-E-Mail: ansehen und bis zum Bestellschluss
 * ändern oder stornieren. Kein Konto – wer den Link hat, darf das. Der Schlüssel steht nur im Link.
 */
export default function BestellungSeite({ slug }: { slug: string }) {
  const { t } = useTranslation('shop')
  const loc = useLocale()
  const { id = '' } = useParams()
  const [schluessel] = useState(() => linkSchluessel('bestellung', id))
  const [ansicht, setAnsicht] = useState<BestellAnsicht | null | undefined>(undefined)
  const [fehler, setFehler] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const [bearbeiten, setBearbeiten] = useState(false)
  useFokusNachWechsel(bearbeiten, '.formular-inhalt h1')
  const [geaendert, setGeaendert] = useState(false)

  const [ladeFehler, setLadeFehler] = useState(false)
  // Nur „nicht gefunden“ heißt, dass es die Bestellung nicht gibt. Ein Netzfehler soll nicht so aussehen,
  // als wäre die Bestellung weg.
  const laden = () => {
    setLadeFehler(false)
    return bestellungAnsehen(id, schluessel).then(setAnsicht).catch((f) => {
      if (istNichtGefunden(f)) setAnsicht(null)
      else setLadeFehler(true)
    })
  }

  useEffect(() => {
    laden()
    // Nur beim Öffnen; nach dem Stornieren lädt `stornieren` selbst neu.
  }, [id, schluessel])

  useEffect(() => { document.title = t('bestellung.titel') }, [t])

  if (ladeFehler) return <LadeFehler nochmal={laden} />
  if (ansicht === undefined) return <Seitenblatt><p className="hand kuli">{t('bestellung.laden')}</p></Seitenblatt>
  if (ansicht === null) {
    return (
      <Seitenblatt>
        <div className="formular-inhalt">
          <h1>{t('bestellung.titel')}</h1>
          <p className="unterzeile">{t('bestellung.fehlt')}</p>
          <Link className="link-knopf" to="/">{t('bestellung.zumZettel')}</Link>
        </div>
      </Seitenblatt>
    )
  }

  const tag = ausSchluessel(ansicht.liefertag)
  const schluss = ausWandText(ansicht.bestellschluss)
  const schlussText = schluss ? `${datumKurz(schluss, loc)} ${uhr(schluss, loc)}` : ''

  const stornieren = async () => {
    if (!window.confirm(t('bestellung.stornierenFrage'))) return
    setFehler(null)
    setLaeuft(true)
    try {
      await bestellungStornieren(id, schluessel)
      await laden()
    } catch (f) {
      setFehler(fehlerCode(f))
    } finally {
      setLaeuft(false)
    }
  }

  return (
    <Seitenblatt kopf={<p className="formular-konto"><strong>{ansicht.baeckereiName}</strong><br />{ansicht.nummer}</p>}>
      {bearbeiten ? (
        <Bearbeiten
          slug={slug}
          id={id}
          schluessel={schluessel}
          ansicht={ansicht}
          fertig={async (ok) => { setBearbeiten(false); if (ok) { setGeaendert(true); await laden() } }}
        />
      ) : (
      <div className="formular-inhalt bestellung-ansicht">
        <p className="schritt">{t('bestellung.titel')}</p>
        <h1>{tag ? datumLang(tag, loc) : ansicht.liefertag}</h1>
        <Stempel className="bestellung-stempel" drehung={-6} verzoegerung={0.3}>{t(`bestellung.status.${ansicht.status}`)}</Stempel>
        <dl className="abriss-daten">
          <dt>{t('abriss.wann')}</dt><dd>{t('abriss.wannWert', { tag: tag ? datumLang(tag, loc) : ansicht.liefertag, uhr: ansicht.zeit })}</dd>
          <dt>{t('abriss.wohin')}</dt>
          {ansicht.ohnePersonendaten
            ? <dd>{t('bestellung.ohnePersonendaten', { tage: LINK_PERSONENDATEN_TAGE })}</dd>
            : <dd>{ansicht.name}, {ansicht.adresse.strasse} {ansicht.adresse.hausnummer}{ansicht.adresse.stock && `/${ansicht.adresse.stock}`}, {ansicht.adresse.plz}</dd>}
          <dt>{t('abriss.was')}</dt>
          <dd>{ansicht.positionen.map((p) => `${p.menge}× ${p.name}`).join(', ')}</dd>
          <dt>{t('abriss.zahlen')}</dt>
          <dd>{t('abriss.zahlenWert', { betrag: euro(ansicht.gesamt, loc), art: t(`wohin.${ansicht.zahlung}`) })}</dd>
          {ansicht.hinweis && (<><dt>{t('wohin.hinweis')}</dt><dd>{ansicht.hinweis}</dd></>)}
        </dl>
        {fehler && <p className="fehlermeldung" role="alert">{t(`bestellung.fehler.${fehler}`, { defaultValue: t('abgelehnt.unbekannt') })}</p>}
        {geaendert && <p className="erfolg" role="status">{t('bestellung.geaendert')}</p>}
        {ansicht.abo && <p className="feld-hilfe">{t('bestellung.ausAbo')}</p>}
        <div className="aktionen">
          {ansicht.stornierbar && (
            <button type="button" className="knopf" onClick={() => { setGeaendert(false); setBearbeiten(true) }}>{t('bestellung.aendern')}</button>
          )}
          {ansicht.stornierbar && (
            <button type="button" className="knopf leise" onClick={stornieren} disabled={laeuft}>{t('bestellung.stornieren')}</button>
          )}
          <Link className="knopf leise" to="/">{t('bestellung.zumZettel')}</Link>
        </div>
        {ansicht.stornierbar
          ? <p className="feld-hilfe">{t('bestellung.stornierbarBis', { schluss: schlussText })}</p>
          : ansicht.status !== 'storniert' && <p className="feld-hilfe">{t('bestellung.nichtMehr')}</p>}
      </div>
      )}
    </Seitenblatt>
  )
}

const korbAus = (a: BestellAnsicht): Warenkorb => Object.fromEntries(a.positionen.map((p) => [p.id, p.menge]))

/**
 * Korb, Lieferfenster, Notiz und Erinnerung ändern. Sortiment und Restmengen kommen vom
 * Zettel der Bäckerei; was diese Bestellung schon belegt, zählt dabei als frei.
 */
function Bearbeiten({ slug, id, schluessel, ansicht, fertig }: {
  slug: string; id: string; schluessel: string; ansicht: BestellAnsicht; fertig: (ok: boolean) => void
}) {
  const { t } = useTranslation('shop')
  const [seite, setSeite] = useState<BaeckereiSeite | null>(null)
  const [beleg, setBeleg] = useState<Belegung | null>(null)
  const [korb, setKorb] = useState<Warenkorb>(() => korbAus(ansicht))
  const [zeit, setZeit] = useState(ansicht.zeit)
  const [hinweis, setHinweis] = useState(ansicht.hinweis)
  const [erinnern, setErinnern] = useState(ansicht.erinnern)
  const [fehler, setFehler] = useState<string | null>(null)
  const [ladeFehler, setLadeFehler] = useState(false)
  const [laeuft, setLaeuft] = useState(false)

  useEffect(() => {
    let aktiv = true
    ladeBaeckereiSeite(slug)
      .then(async (s) => {
        if (!aktiv || !s) return
        setSeite(s)
        const b = await ladeBelegung(s.id, ansicht.liefertag)
        if (aktiv) setBeleg(b)
      })
      .catch(() => { if (aktiv) setLadeFehler(true) })
    return () => { aktiv = false }
  }, [slug, ansicht.liefertag])

  // Ohne Seite und Belegung lässt sich nichts bearbeiten; bei einem Fehler nicht ewig „lädt“ zeigen.
  if (ladeFehler) {
    return (
      <div className="formular-inhalt">
        <p className="fehlermeldung" role="alert">{t('bestellung.ladeFehler')}</p>
        <button type="button" className="link-knopf" onClick={() => fertig(false)}>{t('bestellung.abbrechen')}</button>
      </div>
    )
  }
  if (!seite || !beleg) return <div className="formular-inhalt"><p className="hand kuli">{t('bestellung.laden')}</p></div>

  const eigene = korbAus(ansicht)
  const vergeben = Object.fromEntries(Object.entries(beleg.stueck).map(([pid, n]) => [pid, Math.max(0, n - (eigene[pid] ?? 0))]))
  const setzeMenge = (pid: string, menge: number) => setKorb((k) => {
    const neu = { ...k }
    if (menge <= 0) delete neu[pid]
    else neu[pid] = menge
    return neu
  })

  const speichern = async (e: FormEvent) => {
    e.preventDefault()
    setFehler(null)
    if (Object.keys(korb).length === 0) return setFehler('korb-leer')
    setLaeuft(true)
    try {
      await bestellungAendern(id, schluessel, { korb, zeit, hinweis, erinnern })
      fertig(true)
    } catch (f) {
      setFehler(fehlerCode(f))
      setLaeuft(false)
    }
  }

  return (
    <form className="formular-inhalt" onSubmit={speichern}>
      <h1>{t('bestellung.aendern')}</h1>
      <Bestellliste produkte={seite.produkte} korb={korb} vergeben={vergeben} setzeMenge={setzeMenge} />
      <NichtAufDemZettel seite={seite} korb={korb} namen={new Map(ansicht.positionen.map((p) => [p.id, p.name]))} entfernen={(pid) => setzeMenge(pid, 0)} />
      <Lieferfenster fenster={seite.einstellungen.zeitfenster} zeit={zeit} setZeit={setZeit} bisher={ansicht.zeit} />
      <label className="feld">
        <span>{t('bestellung.hinweis')}</span>
        <input maxLength={200} value={hinweis} onChange={(e) => setHinweis(e.target.value)} />
      </label>
      <label className="ankreuzen">
        <input type="checkbox" checked={erinnern} onChange={(e) => setErinnern(e.target.checked)} />
        <Haken an={erinnern} />
        <span>{t('wohin.erinnern')}</span>
      </label>
      {fehler && (
        <p className="fehlermeldung" role="alert">
          {t(`bestellung.fehler.${fehler}`, { defaultValue: t(`abgelehnt.${fehler}`, { defaultValue: t('abgelehnt.unbekannt') }) })}
        </p>
      )}
      <div className="knopf-reihe">
        <button type="submit" className="knopf" disabled={laeuft}>{t('bestellung.speichern')}</button>
        <button type="button" className="link-knopf" onClick={() => fertig(false)}>{t('bestellung.abbrechen')}</button>
      </div>
    </form>
  )
}
