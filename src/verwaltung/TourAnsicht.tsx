import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Fehler } from '../components/Fehler'
import { Haken } from '../components/Kreis'
import { useLocale } from '../i18n/useLocale'
import { kartenAdresse, kartenLink, routenLinks } from '../lib/tour'
import { ladeliste, offeneStrassen, OHNE_TOUR, teileAuf, type TourTeil } from '../lib/touren'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import type { VerwalteteBestellung } from '../services/pruefeBestellung'
import { speichereRouteBerechnen } from '../services/baeckereien'
import { fehlerCode } from '../services/fehlergrund'
import { datumLang, euro } from '../shared/format'
import { tagSchluessel } from '../shared/zeit'
import { TourenEinteilen } from './TourenEinteilen'
import type { LagenStand } from './useLagen'

/** Name einer Tour für die Oberfläche: eigener Name, „ohne Tour“ oder – wenn es keine Touren gibt – einfach „Tour“. */
export function useTourName(b: VerwalteteBaeckerei) {
  const { t } = useTranslation('verwaltung')
  return (teil: TourTeil) => (teil.tour ? teil.tour.name || t('tour.ohneNamen') : b.touren.length ? t('tour.ohneTour') : t('tour.eine'))
}

/**
 * Die Halte eines Liefertags, je Tour eine Ladeliste: was ins Auto muss, was zu kassieren ist und je Haushalt alles,
 * was man an der Tür braucht. Gedruckt beginnt jede Tour auf einer neuen Seite.
 */
export function TourAnsicht({ b, aendere, tag, offen, lagen }: {
  b: VerwalteteBaeckerei
  aendere: (teil: Partial<VerwalteteBaeckerei>) => void
  tag: Date
  /** Alle nicht stornierten Bestellungen des Tages. */
  offen: VerwalteteBestellung[]
  lagen: LagenStand
}) {
  const { t } = useTranslation('verwaltung')
  const loc = useLocale()
  const name = useTourName(b)
  const [einteilen, setEinteilen] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  const umschalten = async (an: boolean) => {
    setFehler(null)
    aendere({ routeBerechnen: an })
    try { await speichereRouteBerechnen(b.id, an) } catch (f) {
      aendere({ routeBerechnen: !an })
      setFehler(fehlerCode(f))
    }
  }
  const teile = useMemo(() => teileAuf(offen, b.touren, lagen.lagen), [offen, b.touren, lagen])
  const fehlend = b.touren.length ? offeneStrassen(offen, b.touren) : []

  return (
    <div className="tour">
      <div className="nicht-drucken route-wahl">
        <label className="ankreuzen">
          <input type="checkbox" checked={b.routeBerechnen} onChange={(e) => umschalten(e.target.checked)} />
          <Haken an={b.routeBerechnen} />
          <span>{t('tour.berechnen')}</span>
        </label>
        <Fehler code={fehler} />
        {lagen.art === 'laden' && <p className="feld-hilfe" role="status">{t('tour.berechnenLaedt')}</p>}
        {lagen.art === 'fehler' && <p className="tour-fehlend" role="status">{t('tour.berechnenFehler')}</p>}
        {lagen.art === 'da' && !lagen.lagen.start && <p className="tour-fehlend" role="status">{t('tour.startUnbekannt')}</p>}
        {lagen.art === 'da' && lagen.unbekannt.length > 0 && (
          <p className="tour-fehlend" role="status">
            {t('tour.unbekannt', { count: lagen.unbekannt.length })} {lagen.unbekannt.map((x) => `${x.adresse.strasse} ${x.adresse.hausnummer}, ${x.adresse.plz}`).join(' · ')}
          </p>
        )}
      </div>
      {einteilen
        ? <TourenEinteilen b={b} aendere={aendere} bestellungen={offen} fertig={() => setEinteilen(false)} />
        : (
          <div className="nicht-drucken">
            <button type="button" className="knopf klein leise" onClick={() => setEinteilen(true)}>{t('tour.einteilen')}</button>
            {fehlend.length > 0 && <p className="tour-fehlend" role="status">{t('tour.fehlend', { count: fehlend.length })}</p>}
          </div>
        )}
      {teile.map((teil) => (
        <Ladeliste key={teil.tour?.id ?? OHNE_TOUR} b={b} teil={teil} titel={name(teil)} tag={tag} datum={datumLang(tag, loc)} />
      ))}
      <p className="feld-hilfe nicht-drucken">{t('bestellungen.tourHinweis')}</p>
      {/* Die Quellenangabe schreibt das BEV in genau dieser Form vor. */}
      {lagen.art === 'da' && lagen.stand && (
        <p className="feld-hilfe">{t('tour.luftlinie')} © Österreichisches Adressregister, Stichtagsdaten vom {lagen.stand} (<a href="/adressen/LIZENZ.txt" target="_blank" rel="noreferrer">CC BY 4.0</a>)</p>
      )}
    </div>
  )
}

function Ladeliste({ b, teil, titel, tag, datum }: { b: VerwalteteBaeckerei; teil: TourTeil; titel: string; tag: Date; datum: string }) {
  const { t } = useTranslation('verwaltung')
  const { t: tc } = useTranslation('common')
  const loc = useLocale()
  const l = ladeliste(teil.halte)
  const nummer = new Map(teil.halte.map((x, i) => [x.id, i + 1]))

  return (
    <section className="tour-teil">
      <header className="tour-kopf">
        <h3>{titel}<span className="nur-drucken"> · {datum}</span></h3>
        <Link className="knopf klein nicht-drucken" to={`/verwaltung/fahrt?tag=${tagSchluessel(tag)}&tour=${teil.tour?.id ?? OHNE_TOUR}`}>{t('tour.starten')}</Link>
      </header>
      <p className="tour-stand nicht-drucken">{t('tour.stand', { geliefert: l.geliefert, count: l.sackerl })}</p>
      <div className="ladeliste">
        <h4>{t('tour.einladen', { count: l.sackerl })}</h4>
        <ul>{l.gebaeck.map((p) => <li key={p.id}><strong>{p.menge}×</strong> {p.name}</li>)}</ul>
        <p>{t('tour.kassieren')} {euro(l.bar, loc)} {t('bestellungen.zahlung.bar')}{l.karte > 0 && ` · ${euro(l.karte, loc)} ${t('bestellungen.zahlung.karte')}`}</p>
      </div>

      {[...new Set(teil.halte.map((x) => x.zeit))].map((zeit) => {
        const halte = teil.halte.filter((x) => x.zeit === zeit)
        return (
          <div key={zeit} className="tour-fenster">
            <h4>{zeit}</h4>
            <ol className="tour-halte" start={nummer.get(halte[0].id)}>
              {halte.map((x) => (
                <li key={x.id} className={x.status === 'geliefert' ? 'erledigt' : ''}>
                  <span className="haken nur-drucken" aria-hidden />
                  <strong>{x.adresse.strasse} {x.adresse.hausnummer}{x.adresse.stock && `/${x.adresse.stock}`}</strong>, {x.adresse.plz} · {x.kunde.name}
                  {x.kunde.telefon && ` · ${x.kunde.telefon}`}
                  {' '}<a className="nicht-drucken" href={kartenLink(kartenAdresse(x, b.stammdaten.ort))} target="_blank" rel="noreferrer">{t('bestellungen.karte')}</a>
                  {x.status === 'geliefert' && <span className="abzeichen geliefert">{t('bestellungen.status.geliefert')}</span>}
                  <br />
                  <small>{x.nummer} · {x.positionen.map((p) => `${p.menge}× ${p.name}`).join(', ')} · {euro(x.gesamt, loc)} {t(`bestellungen.zahlung.${x.zahlung}`)}</small>
                  {x.hinweis && <><br /><em>{tc('zitat', { text: x.hinweis })}</em></>}
                </li>
              ))}
            </ol>
            <p className="nicht-drucken">
              {routenLinks(halte.map((x) => kartenAdresse(x, b.stammdaten.ort))).map((link, i, alle) => (
                <a key={link} className="knopf klein leise" href={link} target="_blank" rel="noreferrer">
                  {t('bestellungen.route')}{alle.length > 1 ? ` (${i + 1}/${alle.length})` : ''}
                </a>
              ))}
            </p>
          </div>
        )
      })}
    </section>
  )
}
