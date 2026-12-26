import { useTranslation } from 'react-i18next'
import { Groessenwahl } from './Groessenwahl'
import { Sprachwahl } from './Sprachwahl'

/**
 * Schmale Leiste unter dem Tisch, nicht auf dem Papier: Einstellungen des Geräts, nicht Inhalt des Zettels.
 * Sie steht unten, damit oben gleich der Zettel beginnt; der Zettelkopf hat einen kleinen Link hierher
 * („Schrift größer“), damit gerade wer schlecht sieht nicht den ganzen Zettel durchscrollen muss.
 */
export function Anzeigeleiste() {
  const { t } = useTranslation()
  return (
    <div id="anzeige" tabIndex={-1} className="anzeigeleiste nicht-drucken" role="region" aria-label={t('anzeigeleiste')}>
      <Sprachwahl />
      <Groessenwahl />
    </div>
  )
}
