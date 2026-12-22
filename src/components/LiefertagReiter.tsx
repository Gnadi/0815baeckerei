import { useTranslation } from 'react-i18next'
import { useLocale } from '../i18n/useFormat'
import { tagMonat, wochentagKurz } from '../shared/format'

/**
 * Registerreiter oben am Zettel: für welchen Liefertag wird bestellt? Für Screenreader eine Gruppe von
 * Umschaltknöpfen: Das Tab-Muster verspräche Pfeiltasten und ein Panel, die es hier nicht gibt.
 */
export function LiefertagReiter({ tage, gewaehlt, waehle }: { tage: Date[]; gewaehlt: number; waehle: (i: number) => void }) {
  const { t } = useTranslation('shop')
  const loc = useLocale()
  return (
    <div className="reiter" role="group" aria-label={t('reiter')}>
      {tage.map((tag, i) => {
        const aktiv = i === gewaehlt
        return (
          <button key={tag.getTime()} type="button" aria-pressed={aktiv} className={`reiter-tab ${aktiv ? 'aktiv' : ''}`} onClick={() => waehle(i)}>
            {aktiv && <span className="reiter-papier" />}
            <span className="reiter-kw">{wochentagKurz(tag, loc)}</span>
            <span className="reiter-datum">{tagMonat(tag, loc)}</span>
          </button>
        )
      })}
    </div>
  )
}
