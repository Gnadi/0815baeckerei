import { useTranslation } from 'react-i18next'
import { useLocale } from '../i18n/useFormat'
import { datumLang } from '../shared/format'
import type { Anlass } from '../shared/anlaesse'
import { ausSchluessel, tagSchluessel, wandzeit } from '../shared/zeit'
import { werbekalender } from '../shared/werbekalender'
import type { WerbungsInhalt } from './Werbung'

/**
 * Redaktionskalender: Saison, Feste und eingetragener Betriebsurlaub der nächsten Wochen, mit der
 * Vorlage, die dazu passt. Er schlägt nur vor; gepostet wird von Hand (siehe Social Media).
 */
export function Kalender({ w, vorlage }: { w: WerbungsInhalt; vorlage: (a: Anlass) => void }) {
  const { t } = useTranslation('verwaltung')
  const loc = useLocale()
  const heute = wandzeit(new Date())
  const jetzt = tagSchluessel(heute)
  const eintraege = werbekalender(heute, w.seite.einstellungen)
  const tag = (s: string) => datumLang(ausSchluessel(s)!, loc)

  return (
    <section className="verwaltung-abschnitt erster kalender-seite">
      <h2>{t('kalender.titel')}</h2>
      <p className="feld-hilfe">{t('kalender.text')}</p>
      <div className="vorlage-regeln">
        <h3>{t('kalender.rhythmusTitel')}</h3>
        <p>{t('kalender.rhythmus')}</p>
      </div>
      {eintraege.length === 0 && <p className="feld-hilfe">{t('kalender.leer')}</p>}
      <ol className="kalender-liste">
        {eintraege.map((x) => {
          const faellig = x.beitragBis <= jetzt
          return (
            <li key={`${x.schluessel}-${x.ereignis}`} className={faellig ? 'faellig' : ''}>
              <p className="kalender-frist">{faellig ? t('kalender.jetzt') : t('kalender.beitragBis', { datum: tag(x.beitragBis) })}</p>
              <h3>{t(`kalender.ereignisse.${x.schluessel}.name`)}</h3>
              <p className="feld-hilfe">
                {x.bis ? t('kalender.vonBis', { von: tag(x.ereignis), bis: tag(x.bis) }) : t('kalender.am', { datum: tag(x.ereignis) })}
              </p>
              <p>{t(`kalender.ereignisse.${x.schluessel}.tipp`)}</p>
              <button type="button" className="knopf klein leise" onClick={() => vorlage(x.anlass)}>{t('kalender.vorlage')}</button>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
