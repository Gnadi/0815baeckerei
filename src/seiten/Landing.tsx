import { useEffect } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Gebaeck, KrakelFilter } from '../components/Gebaeck'
import { Marke } from '../components/Marke'
import { Sprachwahl } from '../components/Sprachwahl'
import { Stempel } from '../components/Stempel'
import { HAUPTDOMAIN } from '../lib/ziel'

// Wird beim Build vorgerendert (src/entry-server.tsx): beim Rendern kein window, document oder Speicher.
export default function Landing() {
  const { t, i18n } = useTranslation('landing')

  useEffect(() => {
    document.title = t('seitentitel')
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('beschreibung'))
  }, [t, i18n.language])

  return (
    <>
      <KrakelFilter />
      <main className="tisch landing">
        <section className="zettel landing-kopf">
          <span className="klebestreifen rechts" aria-hidden />
          <div className="kopf-zeile">
            <Marke />
            <Stempel className="landing-stempel" drehung={-6}>{t('kostenlos')}</Stempel>
          </div>
          <h1>{t('titel')}</h1>
          <p className="unterzeile">{t('unterzeile')}</p>
          <p className="landing-adresse hand kuli" aria-hidden>
            {t('adresse')}<span className="landing-domain">.{HAUPTDOMAIN}</span>
          </p>
          <div className="landing-aktionen">
            <a className="knopf" href="/demo">{t('demo')}</a>
            <span className="knopf leise gesperrt" aria-disabled="true">
              {t('anlegen')} <small className="hand">({t('bald')})</small>
            </span>
          </div>
          <div className="landing-gebaeck" aria-hidden>
            <Gebaeck form="semmel" />
            <Gebaeck form="brezel" />
            <Gebaeck form="zopf" />
          </div>
        </section>

        <div className="beiblaetter">
          <section className="blatt">
            <h2>{t('schritte.titel')}</h2>
            <ol className="schritte">
              <li><span className="nr">1</span><p><Trans t={t} i18nKey="schritte.eins" components={{ b: <strong /> }} /></p></li>
              <li><span className="nr">2</span><p>{t('schritte.zwei')}</p></li>
              <li><span className="nr">3</span><p>{t('schritte.drei')}</p></li>
            </ol>
          </section>

          <section className="blatt">
            <h2>{t('kunden.titel')}</h2>
            <ul className="haekchen-liste">
              <li>{t('kunden.kontoLos')}</li>
              <li>{t('kunden.abo')}</li>
              <li>{t('kunden.zahlen')}</li>
              <li>{t('kunden.app')}</li>
            </ul>
          </section>

          <section className="blatt">
            <h2>{t('gratis.titel')}</h2>
            <p>{t('gratis.text')}</p>
          </section>
        </div>
      </main>
      <footer className="fuss">
        <p>{t('fuss')}</p>
        <Sprachwahl />
      </footer>
    </>
  )
}
