import { m } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { useLocale } from '../i18n/useFormat'
import { tagMonat, wochentagKurz } from '../shared/format'

/** Registerreiter oben am Zettel: für welchen Liefertag wird bestellt? */
export function LiefertagReiter({ tage, gewaehlt, waehle }: { tage: Date[]; gewaehlt: number; waehle: (i: number) => void }) {
  const { t } = useTranslation('shop')
  const loc = useLocale()
  return (
    <div className="reiter" role="tablist" aria-label={t('reiter')}>
      {tage.map((tag, i) => {
        const aktiv = i === gewaehlt
        return (
          <button key={tag.getTime()} type="button" role="tab" aria-selected={aktiv} className={`reiter-tab ${aktiv ? 'aktiv' : ''}`} onClick={() => waehle(i)}>
            {aktiv && <m.span layoutId="reiter-papier" className="reiter-papier" transition={{ type: 'spring', stiffness: 380, damping: 32 }} />}
            <span className="reiter-kw">{wochentagKurz(tag, loc)}</span>
            <span className="reiter-datum">{tagMonat(tag, loc)}</span>
          </button>
        )
      })}
    </div>
  )
}
