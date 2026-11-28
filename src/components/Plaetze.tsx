import { m } from 'motion/react'
import { Trans, useTranslation } from 'react-i18next'

/** Die Plätze eines Liefertags als Sackerl: vergebene gefüllt, freie nur skizziert, das eigene in Kuli-Blau. */
export function Plaetze({ kapazitaet, vergeben, eigenes }: { kapazitaet: number; vergeben: number; eigenes: boolean }) {
  const { t } = useTranslation('shop')
  const belegt = Math.min(kapazitaet, vergeben)
  const frei = Math.max(0, kapazitaet - belegt - (eigenes ? 1 : 0))
  return (
    <div className="ofen">
      <div className="sackerl-raster" role="img" aria-label={t('plaetze.aria', { vergeben: belegt, gesamt: kapazitaet })}>
        {Array.from({ length: kapazitaet }, (_, i) => {
          const art = i < belegt ? 'voll' : i === belegt && eigenes ? 'deins' : 'frei'
          return (
            <m.svg
              key={i}
              viewBox="0 0 20 24"
              className={`sackerl ${art}`}
              initial={{ opacity: 0, y: -6 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: Math.min(i, 60) * 0.012 }}
            >
              <path d="M3 6h14l-1 16H4z" />
              <path d="M3 6l2-4h10l2 4" />
            </m.svg>
          )
        })}
      </div>
      <p className="ofen-text">
        <Trans t={t} i18nKey="plaetze.frei" values={{ frei, gesamt: kapazitaet }} components={{ b: <strong /> }} />
        {eigenes && <span className="hand kuli">{t('plaetze.deins')}</span>}
      </p>
    </div>
  )
}
