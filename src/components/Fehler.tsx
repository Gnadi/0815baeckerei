import { useTranslation } from 'react-i18next'

/** Fehlermeldung zu einem Firebase- oder Function-Code; Unbekanntes wird allgemein. */
export function Fehler({ code }: { code: string | null }) {
  const { t } = useTranslation('konto')
  if (!code) return null
  return <p className="fehlermeldung" role="alert">{t(`fehler.${code}`, { defaultValue: t('fehler.unbekannt') })}</p>
}
