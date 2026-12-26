import { useFokusNachWechsel } from '../lib/fokus'
import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { Bestellliste } from '../components/Bestellliste'
import { Lieferfenster, NichtAufDemZettel } from './AendernTeile'
import { Haken } from '../components/Kreis'
import { Stempel } from '../components/Stempel'
import { useLocale } from '../i18n/useLocale'
import { Seitenblatt } from '../components/Seitenblatt'
import { linkSchluessel } from '../lib/linkSchluessel'
import { istNichtGefunden, LadeFehler } from './LadeFehler'
import { aboAendern, aboAnsehen } from '../services/abos'
import { ladeBaeckereiSeite } from '../services/baeckereien'
import { fehlerCode } from '../services/fehlergrund'
import type { AboAktion, AboAnsicht } from '../shared/abo'
import { datumKurz, wochentag } from '../shared/format'
import type { BaeckereiSeite, Warenkorb } from '../shared/typen'
import { ausSchluessel, tagSchluessel, wandzeit } from '../shared/zeit'

/** Ein Datum mit dem Wochentag `w`, nur für dessen Namen (1. November 2026 war ein Sonntag). */
const tagMit = (w: number) => new Date(2026, 10, 1 + w)

/**
 * Die Seite hinter dem Abo-Link: ansehen, pausieren, fortsetzen, ändern, kündigen. Ohne Konto –
 * jede Abo-E-Mail bringt einen frischen Link mit.
 */
export default function AboSeite({ slug }: { slug: string }) {
  const { t } = useTranslation('shop')
  const loc = useLocale()
  const { id = '' } = useParams()
  const [schluessel] = useState(() => linkSchluessel('abo', id))
  const [abo, setAbo] = useState<AboAnsicht | null | undefined>(undefined)
  const [modus, setModus] = useState<'ansicht' | 'pausieren' | 'aendern'>('ansicht')
  useFokusNachWechsel(modus, '.formular-inhalt h1')
  const [meldung, setMeldung] = useState<string | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)

  const [ladeFehler, setLadeFehler] = useState(false)
  // Nur „nicht gefunden“ heißt, dass es das Abo nicht gibt; ein Netzfehler bekommt „Nochmal versuchen“.
  const laden = () => {
    setLadeFehler(false)
    return aboAnsehen(id, schluessel).then(setAbo).catch((f) => {
      if (istNichtGefunden(f)) setAbo(null)
      else setLadeFehler(true)
    })
  }
  // laden hängt nur an id und schluessel.
  useEffect(() => { laden() }, [id, schluessel])
  useEffect(() => { document.title = t('abo.titel') }, [t])

  const ausfuehren = async (aktion: AboAktion, erfolg: string) => {
    setFehler(null)
    setMeldung(null)
    setLaeuft(true)
    try {
      await aboAendern(id, schluessel, aktion)
      await laden()
      setModus('ansicht')
      setMeldung(erfolg)
    } catch (f) {
      setFehler(fehlerCode(f))
    } finally {
      setLaeuft(false)
    }
  }

  if (ladeFehler) return <LadeFehler nochmal={laden} />
  if (abo === undefined) return <Seitenblatt><p className="hand kuli">{t('abo.laden')}</p></Seitenblatt>
  if (abo === null) {
    return (
      <Seitenblatt>
        <div className="formular-inhalt">
          <h1>{t('abo.titel')}</h1>
          <p className="unterzeile">{t('abo.fehlt')}</p>
          <Link className="knopf leise" to="/">{t('bestellung.zumZettel')}</Link>
        </div>
      </Seitenblatt>
    )
  }

  const tag = wochentag(tagMit(abo.wochentag), loc)
  const bis = abo.pausiertBis ? ausSchluessel(abo.pausiertBis) : null
  const fehlerText = fehler && t(`abo.fehler.${fehler}`, { defaultValue: t(`abgelehnt.${fehler}`, { defaultValue: t('abgelehnt.unbekannt') }) })

  return (
    <Seitenblatt kopf={<p className="formular-konto"><strong>{abo.baeckereiName}</strong></p>}>
      <div className="formular-inhalt">
        <p className="schritt">{t('abo.titel')}</p>
        <h1>{t('abo.jeden', { tag })}</h1>
        <Stempel className="bestellung-stempel" drehung={-6} verzoegerung={0.3}>
          {abo.status === 'pausiert' && bis ? t('abo.status.pausiertBis', { bis: datumKurz(bis, loc) }) : t(`abo.status.${abo.status}`)}
        </Stempel>

        {modus === 'ansicht' && (
          <>
            <dl className="abriss-daten">
              <dt>{t('abriss.was')}</dt><dd>{abo.positionen.map((p) => `${p.menge}× ${p.name}`).join(', ')}</dd>
              <dt>{t('abriss.wann')}</dt><dd>{t('abo.wannWert', { tag, uhr: abo.zeit })}</dd>
              <dt>{t('abriss.wohin')}</dt>
              <dd>{abo.name}, {abo.adresse.strasse} {abo.adresse.hausnummer}{abo.adresse.stock && `/${abo.adresse.stock}`}, {abo.adresse.plz}</dd>
              {abo.hinweis && (<><dt>{t('wohin.hinweis')}</dt><dd>{abo.hinweis}</dd></>)}
              <dt>{t('abo.kommende')}</dt>
              <dd>
                {abo.kommende.length === 0
                  ? t('abo.nochKeine')
                  : abo.kommende.map((k) => `${datumKurz(ausSchluessel(k.liefertag)!, loc)} (${k.nummer})`).join(', ')}
              </dd>
            </dl>
            <p className="feld-hilfe">{t('abo.hinweisBestellungen')}</p>
            {meldung && <p className="erfolg" role="status">{meldung}</p>}
            {fehlerText && <p className="fehlermeldung" role="alert">{fehlerText}</p>}
            {abo.status === 'unbestaetigt' && (
              <>
                <p className="feld-hilfe">{t('abo.bestaetigenHilfe')}</p>
                <div className="knopf-reihe">
                  <button type="button" className="knopf" disabled={laeuft} onClick={() => ausfuehren({ art: 'bestaetigen' }, t('abo.bestaetigt'))}>{t('abo.bestaetigen')}</button>
                  <button
                    type="button"
                    className="link-knopf gefahr"
                    disabled={laeuft}
                    onClick={() => { if (window.confirm(t('abo.kuendigenFrage'))) ausfuehren({ art: 'kuendigen' }, t('abo.gekuendigt')) }}
                  >
                    {t('abo.kuendigen')}
                  </button>
                </div>
              </>
            )}
            {(abo.status === 'aktiv' || abo.status === 'pausiert') && (
              <div className="knopf-reihe">
                {abo.status === 'pausiert'
                  ? <button type="button" className="knopf" disabled={laeuft} onClick={() => ausfuehren({ art: 'fortsetzen' }, t('abo.fortgesetzt'))}>{t('abo.fortsetzen')}</button>
                  : <button type="button" className="knopf" onClick={() => { setMeldung(null); setModus('pausieren') }}>{t('abo.pausieren')}</button>}
                <button type="button" className="knopf leise" onClick={() => { setMeldung(null); setModus('aendern') }}>{t('abo.aendern')}</button>
                <button
                  type="button"
                  className="link-knopf gefahr"
                  disabled={laeuft}
                  onClick={() => { if (window.confirm(t('abo.kuendigenFrage'))) ausfuehren({ art: 'kuendigen' }, t('abo.gekuendigt')) }}
                >
                  {t('abo.kuendigen')}
                </button>
              </div>
            )}
            <Link className="link-knopf" to="/">{t('bestellung.zumZettel')}</Link>
          </>
        )}

        {modus === 'pausieren' && (
          <Pausieren
            laeuft={laeuft}
            fehler={fehlerText}
            pausieren={(bisText) => ausfuehren({ art: 'pausieren', bis: bisText }, t('abo.pausiert'))}
            abbrechen={() => { setFehler(null); setModus('ansicht') }}
          />
        )}

        {modus === 'aendern' && (
          <Aendern
            slug={slug}
            abo={abo}
            laeuft={laeuft}
            fehler={fehlerText}
            speichern={(a) => ausfuehren(a, t('abo.geaendert'))}
            abbrechen={() => { setFehler(null); setModus('ansicht') }}
          />
        )}
      </div>
    </Seitenblatt>
  )
}

function Pausieren({ laeuft, fehler, pausieren, abbrechen }: { laeuft: boolean; fehler: string | null; pausieren: (bis: string) => void; abbrechen: () => void }) {
  const { t } = useTranslation('shop')
  const heute = tagSchluessel(wandzeit(new Date()))
  const [bis, setBis] = useState(() => tagSchluessel(new Date(wandzeit(new Date()).getTime() + 7 * 86_400_000)))
  return (
    <form className="formular-inhalt" onSubmit={(e) => { e.preventDefault(); pausieren(bis) }}>
      <label className="feld">
        <span>{t('abo.pausierenBis')}</span>
        <input type="date" required min={heute} value={bis} onChange={(e) => setBis(e.target.value)} />
        <small className="feld-hilfe">{t('abo.pausierenHilfe')}</small>
      </label>
      {fehler && <p className="fehlermeldung" role="alert">{fehler}</p>}
      <div className="knopf-reihe">
        <button type="submit" className="knopf" disabled={laeuft}>{t('abo.pausieren')}</button>
        <button type="button" className="link-knopf" onClick={abbrechen}>{t('bestellung.abbrechen')}</button>
      </div>
    </form>
  )
}

function Aendern({ slug, abo, laeuft, fehler, speichern, abbrechen }: {
  slug: string; abo: AboAnsicht; laeuft: boolean; fehler: string | null; speichern: (a: AboAktion) => void; abbrechen: () => void
}) {
  const { t } = useTranslation('shop')
  const [seite, setSeite] = useState<BaeckereiSeite | null>(null)
  const [korb, setKorb] = useState<Warenkorb>(() => Object.fromEntries(abo.positionen.map((p) => [p.id, p.menge])))
  const [zeit, setZeit] = useState(abo.zeit)
  const [hinweis, setHinweis] = useState(abo.hinweis)
  const [erinnern, setErinnern] = useState(abo.erinnern)
  const [eigenerFehler, setEigenerFehler] = useState<string | null>(null)

  useEffect(() => { ladeBaeckereiSeite(slug).then(setSeite).catch(() => setEigenerFehler(t('abgelehnt.unbekannt'))) }, [slug, t])

  if (!seite) return <p className="hand kuli">{eigenerFehler ?? t('abo.laden')}</p>
  const setzeMenge = (pid: string, menge: number) => setKorb((k) => {
    const neu = { ...k }
    if (menge <= 0) delete neu[pid]
    else neu[pid] = menge
    return neu
  })

  const absenden = (e: FormEvent) => {
    e.preventDefault()
    if (Object.keys(korb).length === 0) return setEigenerFehler(t('abgelehnt.korb-leer'))
    setEigenerFehler(null)
    speichern({ art: 'aendern', korb, zeit, hinweis, erinnern })
  }

  return (
    <form className="formular-inhalt" onSubmit={absenden}>
      <p className="feld-hilfe">{t('abo.aendernHilfe')}</p>
      {/* Für ein Abo zählen keine Restmengen: Es gilt für kommende Tage, nicht für heute. */}
      <Bestellliste produkte={seite.produkte} korb={korb} vergeben={{}} setzeMenge={setzeMenge} />
      <NichtAufDemZettel seite={seite} korb={korb} namen={new Map(abo.positionen.map((p) => [p.id, p.name]))} entfernen={(pid) => setzeMenge(pid, 0)} />
      <Lieferfenster fenster={seite.einstellungen.zeitfenster} zeit={zeit} setZeit={setZeit} bisher={abo.zeit} />
      <label className="feld">
        <span>{t('bestellung.hinweis')}</span>
        <input maxLength={200} value={hinweis} onChange={(e) => setHinweis(e.target.value)} />
      </label>
      <label className="ankreuzen">
        <input type="checkbox" checked={erinnern} onChange={(e) => setErinnern(e.target.checked)} />
        <Haken an={erinnern} />
        <span>{t('wohin.erinnern')}</span>
      </label>
      {(eigenerFehler ?? fehler) && <p className="fehlermeldung" role="alert">{eigenerFehler ?? fehler}</p>}
      <div className="knopf-reihe">
        <button type="submit" className="knopf" disabled={laeuft}>{t('bestellung.speichern')}</button>
        <button type="button" className="link-knopf" onClick={abbrechen}>{t('bestellung.abbrechen')}</button>
      </div>
    </form>
  )
}
