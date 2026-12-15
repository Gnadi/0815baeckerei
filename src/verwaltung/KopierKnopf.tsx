import { useState } from 'react'
import { useTranslation } from 'react-i18next'

/** Kopieren mit kurzer Rückmeldung; ohne Berechtigung des Browsers bleibt der Text zum Markieren stehen. */
export function KopierKnopf({ text, beschriftung }: { text: string; beschriftung?: string }) {
  const { t } = useTranslation('verwaltung')
  const [kopiert, setKopiert] = useState(false)
  const kopiere = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setKopiert(true)
      setTimeout(() => setKopiert(false), 2000)
    } catch { /* Der Text steht sichtbar daneben und lässt sich markieren. */ }
  }
  return <button type="button" className="knopf klein" onClick={kopiere} aria-live="polite">{kopiert ? t('social.kopiert') : (beschriftung ?? t('social.kopieren'))}</button>
}
