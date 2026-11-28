import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Briefmarke } from '../components/Marke'
import { Sprachwahl } from '../components/Sprachwahl'

/** Platzhalter bis Phase 1: hier melden sich Bäckereien mit Firebase Auth an. */
export default function Verwaltung({ slug }: { slug: string }) {
  const { t } = useTranslation('verwaltung')
  return (
    <main className="tisch">
      <section className="zettel zettel-leer">
        <Briefmarke className="leer-marke" />
        <h1>{t('titel')}</h1>
        <p className="unterzeile"><strong>{slug}</strong> – {t('bald')}</p>
        <p><Link className="knopf leise" to="/">{t('zurueck')}</Link></p>
      </section>
      <footer className="fuss"><Sprachwahl /></footer>
    </main>
  )
}
