import { useEffect } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Gebaeck, KrakelFilter } from '../components/Gebaeck'
import { Marke } from '../components/Marke'
import { Sprachwahl } from '../components/Sprachwahl'
import { Stempel } from '../components/Stempel'
import { AdressPruefer } from './AdressPruefer'

/** Wo der Quellcode liegt – öffentlich, unter MIT-Lizenz. */
const QUELLCODE = 'https://github.com/Gnadi/0815baeckerei'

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
          <AdressPruefer />
          <div className="landing-aktionen">
            <a className="knopf leise" href="/demo">{t('demo')}</a>
            <a className="link-knopf" href="/anmelden">{t('anmelden')}</a>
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

          <section className="blatt">
            <h2>{t('offen.titel')}</h2>
            <ul className="haekchen-liste">
              <li>{t('offen.quelle')}</li>
              <li>{t('offen.aendern')}</li>
              <li>{t('offen.selbst')}</li>
              <li>{t('offen.immer')}</li>
            </ul>
            <p><a href={QUELLCODE} rel="noopener">{t('offen.link')}</a></p>
          </section>
        </div>
      </main>
      <footer className="fuss">
        <p>{t('fuss')}</p>
        <p className="kleingedruckt"><a href="/impressum">{t('impressum')}</a> · <a href="/datenschutz">{t('datenschutz')}</a></p>
        <Sprachwahl />
      </footer>
    </>
  )
}
