import { useTranslation } from 'react-i18next'
import { locale } from '../lib/format'

/** Die Intl-Locale zur Sprache der Oberfläche. */
export function useLocale(): string {
  const { i18n } = useTranslation()
  return locale(i18n.language)
}
