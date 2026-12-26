import { useEffect } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Gebaeck, KrakelFilter } from '../components/Gebaeck'
import { Marke } from '../components/Marke'
import { Sprachwahl } from '../components/Sprachwahl'
import { Stempel } from '../components/Stempel'
import { HAUPTDOMAIN } from '../lib/ziel'
import { AdressPruefer } from './AdressPruefer'

/** Wo der Quellcode liegt – öffentlich, unter der AGPL-3.0. */
const QUELLCODE = 'https://github.com/Gnadi/0815baeckerei'

/** Das GitHub-Zeichen (Octocat), damit man den Link auf einen Blick erkennt. Nimmt die Textfarbe an. */
function GithubMarke() {
  return (
    <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden focusable="false" fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  )
}

/**
 * Strukturierte Daten für Suchmaschinen: Website, Herausgeber und das Angebot selbst. Der
 * Name der Website erscheint so in den Suchergebnissen als „Semmelpost“ statt als Domain.
 * Bleibt bewusst auf Deutsch, wie die vorgerenderte Seite.
 */
function strukturierteDaten(beschreibung: string) {
  const url = `https://${HAUPTDOMAIN}/`
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', '@id': `${url}#website`, name: 'Semmelpost', url, inLanguage: 'de-AT', publisher: { '@id': `${url}#organisation` } },
      {
        '@type': 'Organization',
        '@id': `${url}#organisation`,
        name: 'Semmelpost',
        url,
        logo: `${url}semmelpost-icon-512.png`,
        sameAs: [QUELLCODE],
      },
      {
        '@type': 'WebApplication',
        name: 'Semmelpost',
        url,
        description: beschreibung,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        inLanguage: ['de-AT', 'en'],
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
        publisher: { '@id': `${url}#organisation` },
      },
    ],
  }).replace(/</g, '\\u003c')
}

// Wird beim Build vorgerendert (src/entry-server.tsx): beim Rendern kein window, document oder Speicher.
export default function Landing() {
  const { t, i18n } = useTranslation('landing')

  useEffect(() => {
    document.title = t('seitentitel')
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('beschreibung'))
  }, [t, i18n.language])

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: strukturierteDaten(t('beschreibung', { lng: 'de' })) }} />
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
            <a className="knopf" href="/anmelden">{t('anmelden')}</a>
            <a className="link-knopf" href="/demo">{t('demo')}</a>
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
            <p><a className="mit-symbol" href={QUELLCODE} rel="noopener"><GithubMarke />{t('offen.link')}</a></p>
          </section>
        </div>
      </main>
      <footer className="fuss">
        <p>{t('fuss')}</p>
        <p className="kleingedruckt"><a href="/impressum">{t('impressum')}</a> · <a href="/datenschutz">{t('datenschutz')}</a> · <a href="/nutzungsbedingungen">{t('nutzungsbedingungen')}</a></p>
        <Sprachwahl />
      </footer>
    </>
  )
}
