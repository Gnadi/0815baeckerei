import { useEffect, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router'
import { abmelden } from '../services/konto'
import { fehlerCode } from '../services/fehlergrund'
import { einladungAnnehmen, einladungAnsehen } from '../services/team'
import type { Recht, Rolle } from '../shared/rechte'
import { AnmeldeFormular } from './AnmeldeFormular'
import { Fehler } from '../components/Fehler'
import { BestaetigenSchritt, KontoSchritt } from './Registrieren'
import { Seitenblatt } from '../components/Seitenblatt'
import { plattformSeite, useKonto } from './useKonto'
import { plattformUrl } from '../lib/ziel'

interface Einladung { baeckereiName: string; email: string; rolle: Rolle; rechte: Recht[] }

/**
 * Die Seite hinter dem Einladungslink, unter der Adresse der Bäckerei. Ohne Konto: anlegen
 * und bestätigen; mit Konto: anmelden. Angenommen wird nur mit der eingeladenen E-Mail.
 */
export default function EinladungSeite() {
  const { t } = useTranslation('konto')
  const { t: tv } = useTranslation('verwaltung')
  const [suche] = useSearchParams()
  const schluessel = suche.get('k') ?? ''
  const navigate = useNavigate()
  const { konto, bestaetigungPruefen } = useKonto()
  const [einladung, setEinladung] = useState<Einladung | null | undefined>(undefined)
  const [schonKonto, setSchonKonto] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)

  useEffect(() => {
    let aktiv = true
    einladungAnsehen({ schluessel })
      .then((e) => { if (aktiv) setEinladung(e) })
      .catch((f: unknown) => { console.warn('Einladung nicht geladen', f); if (aktiv) setEinladung(null) })
    return () => { aktiv = false }
  }, [schluessel])

  if (einladung === undefined || konto === undefined) return <Seitenblatt><p className="hand kuli">{t('laden')}</p></Seitenblatt>
  if (einladung === null) {
    return <Seitenblatt><div className="formular-inhalt"><h1>{t('einladung.titel')}</h1><p className="unterzeile">{t('einladung.ungueltig')}</p></div></Seitenblatt>
  }

  const kopf = (
    <>
      <p className="schritt">{t('einladung.titel')}</p>
      <h1>{einladung.baeckereiName}</h1>
      <p className="unterzeile">
        <Trans t={t} i18nKey="einladung.text" values={{ rolle: tv(`rolle.${einladung.rolle}`), email: einladung.email }} components={{ b: <strong /> }} />
      </p>
      {einladung.rolle === 'mitarbeit' && einladung.rechte.length > 0 && (
        <p className="feld-hilfe">{t('einladung.rechte', { rechte: einladung.rechte.map((r) => tv(`recht.${r}`)).join(', ') })}</p>
      )}
    </>
  )
  const weiter = plattformSeite('anmelden', plattformUrl(window.location))

  if (!konto) {
    return (
      <Seitenblatt>
        {schonKonto ? (
          <>
            {kopf}
            <AnmeldeFormular titel={t('anmelden.knopf')} weiter={weiter} emailHinweis={einladung.email} />
            <button type="button" className="link-knopf" onClick={() => setSchonKonto(false)}>{t('registrieren.nochKeinKonto')}</button>
          </>
        ) : (
          <>
            <KontoSchritt kopf={kopf} vorgabeEmail={einladung.email} />
            <button type="button" className="link-knopf" onClick={() => setSchonKonto(true)}>{t('registrieren.schonKonto')}</button>
          </>
        )}
      </Seitenblatt>
    )
  }

  const kontoKopf = (
    <p className="formular-konto">
      {t('angemeldetAls', { email: konto.email })} · <button type="button" className="link-knopf" onClick={() => abmelden()}>{t('abmelden')}</button>
    </p>
  )
  if (!konto.bestaetigt) return <Seitenblatt kopf={kontoKopf}><BestaetigenSchritt email={konto.email} pruefen={bestaetigungPruefen} /></Seitenblatt>
  if (konto.email.toLowerCase() !== einladung.email) {
    return (
      <Seitenblatt kopf={kontoKopf}>
        <div className="formular-inhalt">
          {kopf}
          <p className="fehlermeldung">{t('einladung.falscheEmail', { email: einladung.email })}</p>
        </div>
      </Seitenblatt>
    )
  }

  const annehmen = async () => {
    setFehler(null)
    setLaeuft(true)
    try {
      await einladungAnnehmen({ schluessel })
      navigate('/verwaltung', { replace: true })
    } catch (f) {
      setFehler(fehlerCode(f))
      setLaeuft(false)
    }
  }

  return (
    <Seitenblatt kopf={kontoKopf}>
      <div className="formular-inhalt">
        {kopf}
        <Fehler code={fehler} />
        <div className="aktionen">
          <button type="button" className="knopf" onClick={annehmen} disabled={laeuft}>{t('einladung.annehmen')}</button>
        </div>
      </div>
    </Seitenblatt>
  )
}
