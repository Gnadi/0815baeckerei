import type { ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Kanaele } from '../components/Kanaele'
import { BETREIBER } from '../config/betreiber'
import { adresseVon, plattformUrl } from '../lib/ziel'
import type { BaeckereiSeite } from '../shared/typen'

/** Fuß des Zettels: Bäckerei, ihre Kanäle, Impressum, Datenschutz und der Meldeweg. `children` ist die Zeitmaschine der Demo. */
export function ZettelFuss({ b, demo, children }: { b: BaeckereiSeite; demo?: boolean; children?: ReactNode }) {
  const { t } = useTranslation('shop')
  return (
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
      {children}
    </footer>
  )
}
