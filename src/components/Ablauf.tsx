import { m } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { useLocale } from '../i18n/useLocale'
import { uhr, wochentagKurz } from '../shared/format'
import { backbeginn, bestellschluss, lieferzeit, type Phase, type TagesStand } from '../shared/liefertage'
import type { Einstellungen } from '../shared/typen'

const BREITE: Record<Phase, number> = { offen: 26, zu: 18, backstube: 20, unterwegs: 18, danke: 18 }
const REIHE: Phase[] = ['offen', 'zu', 'backstube', 'unterwegs', 'danke']

/** Wo der nächste Liefertag gerade steht – vom Bestellen bis zum Frühstück. */
export function Ablauf({ stand, e }: { stand: TagesStand; e: Einstellungen }) {
  const { t } = useTranslation('shop')
  const loc = useLocale()
  const schluss = bestellschluss(stand.liefertag, e)
  const ofen = backbeginn(stand.liefertag, e)
  const { beginn, ende } = lieferzeit(stand.liefertag, e)
  const zeiten: Record<Phase, string> = {
    offen: t('ablauf.bis', { wann: `${wochentagKurz(schluss, loc)} ${uhr(schluss, loc)}` }),
    zu: `${uhr(schluss, loc)} – ${uhr(ofen, loc)}`,
    backstube: t('ablauf.ab', { uhr: uhr(ofen, loc) }),
    unterwegs: `${uhr(beginn, loc)} – ${uhr(ende, loc)}`,
    danke: t('ablauf.danach'),
  }

  let x = 0
  for (const p of REIHE) {
    if (p === stand.phase) { x += stand.fortschritt * BREITE[p]; break }
    x += BREITE[p]
  }

  return (
    <div className="wochenuhr" role="group" aria-label={t('ablauf.label')}>
      <div className="wochenuhr-spur">
        {REIHE.map((p) => (
          <div key={p} className={`abschnitt ${p === stand.phase ? 'jetzt' : ''}`} style={{ width: `${BREITE[p]}%` }}>
            <span className="abschnitt-titel">{t(`ablauf.${p}`)}</span>
            <span className="abschnitt-zeit">{zeiten[p]}</span>
          </div>
        ))}
        <m.div className={`wochenuhr-zeiger ${x > 75 ? 'rechts' : ''}`} initial={false} animate={{ left: `${x}%` }} transition={{ type: 'spring', stiffness: 80, damping: 16 }}>
          <span className="zeiger-text">{t('ablauf.hier')}</span>
        </m.div>
      </div>
    </div>
  )
}
