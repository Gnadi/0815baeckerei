import { useTranslation } from 'react-i18next'
import { Groessenwahl } from './Groessenwahl'
import { Sprachwahl } from './Sprachwahl'

/** Schmale Leiste über dem Tisch, nicht auf dem Papier: Einstellungen des Geräts, nicht Inhalt des Zettels. */
export function Kopfleiste() {
  const { t } = useTranslation()
  return (
    <div className="kopfleiste nicht-drucken" role="region" aria-label={t('kopfleiste')}>
      <Sprachwahl />
      <Groessenwahl />
    </div>
  )
}
