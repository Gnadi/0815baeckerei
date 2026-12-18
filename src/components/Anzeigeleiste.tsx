import { useTranslation } from 'react-i18next'
import { Groessenwahl } from './Groessenwahl'
import { Sprachwahl } from './Sprachwahl'

/**
 * Schmale Leiste unter dem Tisch, nicht auf dem Papier: Einstellungen des Geräts, nicht Inhalt des Zettels.
 * Sie steht unten, damit oben gleich der Zettel beginnt; wer Sprache oder Größe ändern will, sucht einmal danach.
 */
export function Anzeigeleiste() {
  const { t } = useTranslation()
  return (
    <div className="anzeigeleiste nicht-drucken" role="region" aria-label={t('anzeigeleiste')}>
      <Sprachwahl />
      <Groessenwahl />
    </div>
  )
}
