import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Briefmarke } from '../components/Marke'
import { Sprachwahl } from '../components/Sprachwahl'
import { DEMO_BAECKEREI, DEMO_LETZTES_MAL, demoBelegung, LEERE_BELEGUNG } from '../demo/demoBaeckerei'
import { plattformUrl } from '../lib/ziel'
import type { BaeckereiSeite } from '../shared/typen'
import { Zettel } from './Zettel'

type Zustand = { art: 'laden' } | { art: 'fehlt' } | { art: 'fehler' } | { art: 'da'; b: BaeckereiSeite }

// Bis Phase 3 gibt es keine echten Bestellungen, also ist für echte Bäckereien nichts vergeben.
const keineBelegung = () => LEERE_BELEGUNG

export function ShopSeite({ slug, demo }: { slug: string; demo: boolean }) {
  const { t } = useTranslation('shop')
  const [zustand, setZustand] = useState<Zustand>(() => (demo ? { art: 'da', b: DEMO_BAECKEREI } : { art: 'laden' }))
  const [versuch, setVersuch] = useState(0)

  useEffect(() => {
    if (demo) return
    let aktiv = true
    setZustand({ art: 'laden' })
    import('../services/baeckereien')
      .then(({ ladeBaeckereiSeite }) => ladeBaeckereiSeite(slug))
      .then((b) => { if (aktiv) setZustand(b ? { art: 'da', b } : { art: 'fehlt' }) })
      .catch((fehler: unknown) => {
        console.error('Bäckerei konnte nicht geladen werden', fehler)
        if (aktiv) setZustand({ art: 'fehler' })
      })
    return () => { aktiv = false }
  }, [slug, demo, versuch])

  useEffect(() => {
    if (zustand.art === 'da') document.title = `${zustand.b.name} · Semmelpost`
  }, [zustand])

  if (zustand.art === 'da') {
    return <Zettel b={zustand.b} belegung={demo ? demoBelegung : keineBelegung} demo={demo} letztesMalDemo={demo ? DEMO_LETZTES_MAL : undefined} />
  }

  return (
    <main className="tisch">
      <section className="zettel zettel-leer" aria-busy={zustand.art === 'laden'}>
        <Briefmarke className="leer-marke" />
        {zustand.art === 'laden' && <p className="hand kuli">{t('laden')}</p>}
        {zustand.art === 'fehlt' && (
          <>
            <h1>{t('fehlt.titel')}</h1>
            <p className="unterzeile">{t('fehlt.text')}</p>
            <p><a className="knopf" href={plattformUrl(window.location)}>{t('fehlt.zurueck')}</a></p>
          </>
        )}
        {zustand.art === 'fehler' && (
          <>
            <h1>{t('fehler.titel')}</h1>
            <p className="unterzeile">{t('fehler.text')}</p>
            <p><button type="button" className="knopf" onClick={() => setVersuch((v) => v + 1)}>{t('fehler.nochmal')}</button></p>
          </>
        )}
      </section>
      <footer className="fuss"><Sprachwahl /></footer>
    </main>
  )
}
