import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams, useSearchParams } from 'react-router'
import { Stempel } from '../components/Stempel'
import { useLocale } from '../i18n/useFormat'
import { Seitenblatt } from '../konto/Seitenblatt'
import { bestellungAnsehen, bestellungStornieren } from '../services/bestellungen'
import { fehlerCode } from '../services/konto'
import type { BestellAnsicht } from '../shared/bestellung'
import { datumKurz, datumLang, euro, uhr } from '../shared/format'
import { ausSchluessel } from '../shared/zeit'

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
 * stornieren. Kein Konto – wer den Link hat, darf das. Der Schlüssel steht nur im Link.
 */
export default function BestellungSeite() {
  const { t } = useTranslation('shop')
  const loc = useLocale()
  const { id = '' } = useParams()
  const [suche] = useSearchParams()
  const schluessel = suche.get('k') ?? ''
  const [ansicht, setAnsicht] = useState<BestellAnsicht | null | undefined>(undefined)
  const [fehler, setFehler] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)

  const laden = () =>
    bestellungAnsehen(id, schluessel).then(setAnsicht).catch(() => setAnsicht(null))

  useEffect(() => {
    laden()
    // Nur beim Öffnen; nach dem Stornieren lädt `stornieren` selbst neu.
  }, [id, schluessel])

  useEffect(() => { document.title = t('bestellung.titel') }, [t])

  if (ansicht === undefined) return <Seitenblatt><p className="hand kuli">{t('bestellung.laden')}</p></Seitenblatt>
  if (ansicht === null) {
    return (
      <Seitenblatt>
        <div className="formular-inhalt">
          <h1>{t('bestellung.titel')}</h1>
          <p className="unterzeile">{t('bestellung.fehlt')}</p>
          <Link className="knopf leise" to="/">{t('bestellung.zumZettel')}</Link>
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
      <div className="formular-inhalt bestellung-ansicht">
        <p className="schritt">{t('bestellung.titel')}</p>
        <h1>{tag ? datumLang(tag, loc) : ansicht.liefertag}</h1>
        <Stempel className="bestellung-stempel" drehung={-6} verzoegerung={0.3}>{t(`bestellung.status.${ansicht.status}`)}</Stempel>
        <dl className="abriss-daten">
          <dt>{t('abriss.wann')}</dt><dd>{t('abriss.wannWert', { tag: tag ? datumLang(tag, loc) : ansicht.liefertag, uhr: ansicht.zeit })}</dd>
          <dt>{t('abriss.wohin')}</dt>
          <dd>{ansicht.name}, {ansicht.adresse.strasse} {ansicht.adresse.hausnummer}{ansicht.adresse.stock && `/${ansicht.adresse.stock}`}, {ansicht.adresse.plz}</dd>
          <dt>{t('abriss.was')}</dt>
          <dd>{ansicht.positionen.map((p) => `${p.menge}× ${p.name}`).join(', ')}</dd>
          <dt>{t('abriss.zahlen')}</dt>
          <dd>{t('abriss.zahlenWert', { betrag: euro(ansicht.gesamt, loc), art: t(`wohin.${ansicht.zahlung}`) })}</dd>
          {ansicht.hinweis && (<><dt>{t('wohin.hinweis')}</dt><dd>{ansicht.hinweis}</dd></>)}
        </dl>
        {fehler && <p className="fehlermeldung" role="alert">{t(`bestellung.fehler.${fehler}`, { defaultValue: t('abgelehnt.unbekannt') })}</p>}
        <div className="knopf-reihe">
          {ansicht.stornierbar && (
            <button type="button" className="knopf" onClick={stornieren} disabled={laeuft}>{t('bestellung.stornieren')}</button>
          )}
          <Link className="knopf leise" to="/">{t('bestellung.zumZettel')}</Link>
        </div>
        {ansicht.stornierbar
          ? <p className="feld-hilfe">{t('bestellung.stornierbarBis', { schluss: schlussText })}</p>
          : ansicht.status !== 'storniert' && <p className="feld-hilfe">{t('bestellung.nichtMehr')}</p>}
      </div>
    </Seitenblatt>
  )
}
