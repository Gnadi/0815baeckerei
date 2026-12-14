import { useTranslation } from 'react-i18next'
import { hatKanaele, KANAELE_LINKS, type Kanaele as KanaeleLinks } from '../shared/kanaele'

const NAMEN = { instagram: 'Instagram', facebook: 'Facebook', whatsapp: 'WhatsApp', google: 'Google' } as const

/**
 * „Folgt uns“ in der Fußzeile des Zettels. Die Links hat die Bäckerei eingetragen; sie sind schon
 * beim Speichern und beim Veröffentlichen auf Adressen ihres Anbieters beschränkt (shared/kanaele.ts).
 * `nofollow ugc`, weil sie nicht von uns stammen.
 */
export function Kanaele({ kanaele }: { kanaele: KanaeleLinks }) {
  const { t } = useTranslation('shop')
  if (!hatKanaele(kanaele)) return null
  return (
    <p className="kleingedruckt kanaele">
      {t('fuss.folgen')}{' '}
      {KANAELE_LINKS.filter((k) => kanaele[k]).map((k, i) => (
        <span key={k}>{i > 0 && ' · '}<a href={kanaele[k]} target="_blank" rel="noopener noreferrer nofollow ugc">{NAMEN[k]}</a></span>
      ))}
    </p>
  )
}
