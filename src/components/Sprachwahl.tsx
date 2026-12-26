import { useTranslation } from 'react-i18next'
import { SPRACHEN, wechsleSprache } from '../i18n'

export function Sprachwahl() {
  const { t, i18n } = useTranslation()
  return (
    <div className="sprachwahl" role="group" aria-label={t('sprache.label')}>
      {SPRACHEN.map((s) => (
        <button
          key={s}
          type="button"
          lang={s}
          aria-pressed={i18n.language === s}
          className={i18n.language === s ? 'aktiv' : ''}
          onClick={() => { wechsleSprache(s).catch(() => {}) }}
        >
          {t(`sprache.${s}`)}
        </button>
      ))}
    </div>
  )
}
