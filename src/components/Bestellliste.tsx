import { AnimatePresence, m } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { useLocale } from '../i18n/useFormat'
import { euro } from '../shared/format'
import type { Produkt, Warenkorb } from '../shared/typen'
import { Gebaeck } from './Gebaeck'
import { Stempel } from './Stempel'

interface Props {
  produkte: Produkt[]
  korb: Warenkorb
  /** Für den gewählten Liefertag schon vergebene Stück pro Produkt. */
  vergeben: Record<string, number>
  setzeMenge: (id: string, menge: number) => void
}

export function Bestellliste({ produkte, korb, vergeben, setzeMenge }: Props) {
  const { t } = useTranslation('shop')
  const { t: tc } = useTranslation('common')
  const loc = useLocale()
  return (
    <ol className="liste">
      {produkte.map((p) => {
        const menge = korb[p.id] ?? 0
        const rest = Math.max(0, p.kontingent - (vergeben[p.id] ?? 0))
        const aus = rest <= 0
        const allergene = p.allergene.map((a) => `${a} ${tc(`allergene.${a}`)}`).join(', ')
        return (
          <li key={p.id} className={`zeile ${aus ? 'aus' : ''} ${menge > 0 ? 'gewaehlt' : ''}`}>
            <Gebaeck form={p.form} className="zeile-bild" />
            <div className="zeile-text">
              <span className="zeile-name">{p.name}</span>
              <span className="zeile-notiz">
                {p.notiz}
                {p.allergene.length > 0 && (
                  <abbr className="zeile-allergene" title={t('liste.allergene', { liste: allergene })}> {p.allergene.join(' ')}</abbr>
                )}
              </span>
              <span className="zeile-rest">
                <span className="rest-preis">{euro(p.preis, loc)} · </span>
                {aus ? t('liste.aus') : rest <= 10 ? t('liste.nurNoch', { n: rest }) : t('liste.noch', { n: rest })}
              </span>
            </div>
            <span className="zeile-preis">{euro(p.preis, loc)}</span>
            {aus ? (
              <div className="zeile-aus">
                <Stempel drehung={-10} verzoegerung={0}>{t('liste.stempel')}</Stempel>
              </div>
            ) : (
              <div className="zaehler" role="group" aria-label={t('liste.anzahl', { name: p.name })}>
                <button type="button" onClick={() => setzeMenge(p.id, menge - 1)} disabled={menge === 0} aria-label={t('liste.weniger', { name: p.name })}>−</button>
                <span className="zaehler-feld">
                  <AnimatePresence mode="popLayout" initial={false}>
                    {menge > 0 && (
                      <m.span
                        key={menge}
                        className="hand kuli"
                        initial={{ opacity: 0, y: -8, rotate: -12, scale: 1.4 }}
                        animate={{ opacity: 1, y: 0, rotate: -4, scale: 1 }}
                        exit={{ opacity: 0, y: 8 }}
                        transition={{ type: 'spring', stiffness: 500, damping: 22 }}
                      >
                        {menge}
                      </m.span>
                    )}
                  </AnimatePresence>
                </span>
                <button type="button" onClick={() => setzeMenge(p.id, Math.min(menge + 1, rest))} disabled={menge >= rest} aria-label={t('liste.mehr', { name: p.name })}>+</button>
              </div>
            )}
            {aus && <m.span className="durchgestrichen" initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ duration: 0.5, delay: 0.3 }} aria-hidden />}
          </li>
        )
      })}
    </ol>
  )
}
