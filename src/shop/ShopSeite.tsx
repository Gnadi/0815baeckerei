import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Briefmarke } from '../components/Marke'
import { Sprachwahl } from '../components/Sprachwahl'
import { DEMO_BAECKEREI, DEMO_LETZTES_MAL, demoBelegung } from '../demo/demoBaeckerei'
import type { Belegung, BestellEingabe } from '../shared/bestellung'
import { tagSchluessel } from '../shared/zeit'
import { plattformUrl } from '../lib/ziel'
import type { BaeckereiSeite } from '../shared/typen'
import { Zettel } from './Zettel'

type Zustand = { art: 'laden' } | { art: 'fehlt' } | { art: 'fehler' } | { art: 'da'; b: BaeckereiSeite }

// Bestellen, Belegung und Fehlercodes brauchen Firebase; sie werden erst geladen, wenn sie
// gebraucht werden, damit der Zettel schnell da ist.
const bestellen = async (eingabe: BestellEingabe) => (await import('../services/bestellungen')).bestellen(eingabe)
const fehlerCode = (f: unknown) => {
  const c = (f as { code?: string; message?: string })
  // Functions melden den Grund als Nachricht (functions/src/index.ts), Netzfehler als Code.
  return c.code === 'functions/unavailable' || c.code === 'functions/internal' ? c.code : (c.message ?? 'unbekannt')
}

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
    const b = zustand.b
    const belegung = demo
      ? demoBelegung
      : async (tag: Date): Promise<Belegung> => (await import('../services/bestellungen')).ladeBelegung(b.id, tagSchluessel(tag))
    return (
      <Zettel
        b={b}
        belegung={belegung}
        bestellen={demo ? undefined : bestellen}
        fehlerCode={fehlerCode}
        demo={demo}
        letztesMalDemo={demo ? DEMO_LETZTES_MAL : undefined}
      />
    )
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
