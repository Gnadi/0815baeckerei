import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { AnmeldeFormular } from '../konto/AnmeldeFormular'
import { Seitenblatt } from '../components/Seitenblatt'
import { plattformSeite, useKonto } from '../konto/useKonto'
import { adresseVon, plattformUrl } from '../lib/ziel'
import { ladeVerwaltung, type VerwaltungsStand } from '../services/baeckereien'
import { abmelden } from '../services/konto'
import { Rahmen } from './Rahmen'

type Stand = VerwaltungsStand | { art: 'laden' } | { art: 'fehler' }

/** Die Verwaltung einer Bäckerei unter ihrer eigenen Adresse. Wer dazugehört, entscheiden die Regeln. */
export default function Verwaltung({ slug }: { slug: string }) {
  const { t } = useTranslation('verwaltung')
  const { t: tk } = useTranslation('konto')
  const { konto } = useKonto()
  const [stand, setStand] = useState<Stand>({ art: 'laden' })
  const [versuch, setVersuch] = useState(0)

  useEffect(() => {
    if (!konto?.uid) return
    let aktiv = true
    setStand({ art: 'laden' })
    ladeVerwaltung(slug, konto.uid)
      .then((s) => { if (aktiv) setStand(s) })
      .catch((f: unknown) => {
        console.error('Verwaltung konnte nicht geladen werden', f)
        if (aktiv) setStand({ art: 'fehler' })
      })
    return () => { aktiv = false }
  }, [slug, konto?.uid, versuch])

  useEffect(() => { document.title = `${t('titel')} · ${adresseVon(slug)}` }, [slug, t])

  const kopf = konto ? (
    <div className="konto-leiste">
      <span className="konto-mail">{tk('angemeldetAls', { email: konto.email })}</span>
      <button type="button" className="knopf klein leise" onClick={() => abmelden()}>{tk('abmelden')}</button>
    </div>
  ) : null

  if (konto === undefined) return <Seitenblatt><p className="hand kuli">{tk('laden')}</p></Seitenblatt>
  if (konto === null) {
    return (
      <Seitenblatt>
        <AnmeldeFormular
          titel={tk('anmelden.verwaltungTitel', { name: adresseVon(slug) })}
          text={tk('anmelden.verwaltungText')}
          weiter={plattformSeite('anmelden', plattformUrl(window.location))}
        />
        <p className="nebenlink"><Link to="/">{t('zurueck')}</Link></p>
      </Seitenblatt>
    )
  }
  if (!konto.bestaetigt) return <Seitenblatt kopf={kopf}><p className="unterzeile">{t('unbestaetigt')}</p></Seitenblatt>
  if (stand.art === 'laden') return <Seitenblatt kopf={kopf}><p className="hand kuli">{tk('laden')}</p></Seitenblatt>
  if (stand.art !== 'da') {
    return (
      <Seitenblatt kopf={kopf}>
        <div className="formular-inhalt">
          <h1>{t('titel')}</h1>
          <p className="unterzeile">{t(stand.art)}</p>
          {stand.art === 'fehler' && <button type="button" className="knopf" onClick={() => setVersuch((v) => v + 1)}>{t('nochmal')}</button>}
        </div>
      </Seitenblatt>
    )
  }
  return <Rahmen start={stand.baeckerei} email={konto.email} uid={konto.uid} />
}
