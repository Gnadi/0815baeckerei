import { useTranslation } from 'react-i18next'
import { Seitenblatt } from '../components/Seitenblatt'

/** Ob eine Function „nicht gefunden“ gemeldet hat – im Unterschied zu einem Netz- oder Serverfehler. */
export const istNichtGefunden = (f: unknown) => typeof f === 'object' && f !== null && (f as { code?: unknown }).code === 'functions/not-found'

/** Seite hinter einem Link aus der E-Mail lässt sich gerade nicht laden: Hinweis und „Nochmal versuchen“. */
export function LadeFehler({ nochmal }: { nochmal: () => void }) {
  const { t } = useTranslation('shop')
  return (
    <Seitenblatt>
      <div className="formular-inhalt" role="alert">
        <h1>{t('fehler.titel')}</h1>
        <p className="unterzeile">{t('fehler.text')}</p>
        <button type="button" className="knopf" onClick={nochmal}>{t('fehler.nochmal')}</button>
      </div>
    </Seitenblatt>
  )
}
