import { useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { anzeigeGroesse, beobachteGroesse, GROESSEN, istGroesse, setzeGroesse } from '../lib/anzeigeGroesse'

/**
 * Auswahl, wie groß alles angezeigt wird – für Bäckerei und Kundschaft gleich. Mehrere Auswahlen auf
 * einer Seite bleiben über den gemeinsamen Zustand in lib/anzeigeGroesse.ts im Gleichschritt.
 */
export function Groessenwahl() {
  const { t } = useTranslation()
  // Beim Vorrendern in Node gibt es keinen Speicher: dort gilt „automatisch“.
  const wert = useSyncExternalStore(beobachteGroesse, anzeigeGroesse, () => 'auto' as const)
  return (
    <label className="groessenwahl nicht-drucken">
      <span>{t('anzeige.label')}</span>
      <select value={wert} onChange={(e) => { if (istGroesse(e.target.value)) setzeGroesse(e.target.value) }}>
        {GROESSEN.map((g) => <option key={g} value={g}>{t(`anzeige.${g}`)}</option>)}
      </select>
    </label>
  )
}
