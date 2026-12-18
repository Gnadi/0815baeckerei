import { useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { anzeigeGroesse, beobachteGroesse, GROESSEN, setzeGroesse } from '../lib/anzeigeGroesse'

/**
 * „Größe − Normal +“ in der Anzeigeleiste – für Bäckerei und Kundschaft gleich. Mehrere davon auf einer
 * Seite bleiben über den gemeinsamen Zustand in lib/anzeigeGroesse.ts gleich.
 */
export function Groessenwahl() {
  const { t } = useTranslation()
  // Beim Vorrendern in Node gibt es keinen Speicher: dort gilt die normale Größe.
  const wert = useSyncExternalStore(beobachteGroesse, anzeigeGroesse, () => 'normal' as const)
  const stufe = GROESSEN.indexOf(wert)
  return (
    <div className="groessenwahl" role="group" aria-label={t('anzeige.label')}>
      <span className="groessenwahl-titel" aria-hidden>{t('anzeige.label')}</span>
      <button type="button" aria-label={t('anzeige.kleiner')} title={t('anzeige.kleiner')} disabled={stufe === 0} onClick={() => setzeGroesse(GROESSEN[stufe - 1])}>−</button>
      <span className="groessenwahl-stufe" aria-live="polite">{t(`anzeige.${wert}`)}</span>
      <button type="button" aria-label={t('anzeige.groesser')} title={t('anzeige.groesser')} disabled={stufe === GROESSEN.length - 1} onClick={() => setzeGroesse(GROESSEN[stufe + 1])}>+</button>
    </div>
  )
}
