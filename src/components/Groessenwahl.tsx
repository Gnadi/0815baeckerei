import { useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { anzeigeGroesse, beobachteGroesse, GROESSEN, setzeGroesse } from '../lib/anzeigeGroesse'

/**
 * Drei A in wachsender Größe, wie man sie von Zeitungsseiten kennt – für Bäckerei und Kundschaft gleich.
 * Mehrere davon auf einer Seite bleiben über den gemeinsamen Zustand in lib/anzeigeGroesse.ts gleich.
 */
export function Groessenwahl() {
  const { t } = useTranslation()
  // Beim Vorrendern in Node gibt es keinen Speicher: dort gilt die normale Größe.
  const wert = useSyncExternalStore(beobachteGroesse, anzeigeGroesse, () => 'normal' as const)
  return (
    <div className="groessenwahl nicht-drucken" role="group" aria-label={t('anzeige.label')}>
      {GROESSEN.map((g) => (
        <button
          key={g}
          type="button"
          className={`groesse-${g}`}
          aria-pressed={wert === g}
          aria-label={t(`anzeige.${g}`)}
          title={t(`anzeige.${g}`)}
          onClick={() => setzeGroesse(g)}
        >
          A
        </button>
      ))}
    </div>
  )
}
