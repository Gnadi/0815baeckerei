import { useTranslation } from 'react-i18next'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'

/** Der Kopf jedes Blatts, das eine Firma bekommt (Lieferschein, Monatsaufstellung): wer liefert, und was es ist. */
export function Briefkopf({ b, titel, zusatz }: { b: VerwalteteBaeckerei; titel: string; zusatz: string }) {
  const { t } = useTranslation('verwaltung')
  const k = b.kontakt
  const anschrift = [k.strasse, [k.plz, k.ort].filter(Boolean).join(' ')].filter(Boolean).join(', ')
  return (
    <header>
      <div>
        <strong>{b.stammdaten.name}</strong>
        {k.firma && k.firma !== b.stammdaten.name && <span>{k.firma}</span>}
        <span>{anschrift || b.stammdaten.ort}</span>
        <span>{[k.telefon, k.email].filter(Boolean).join(' · ')}</span>
        {k.uid && <span>{t('bestellungen.lieferschein.uid', { uid: k.uid })}</span>}
      </div>
      <div className="lieferschein-titel">
        <h3>{titel}</h3>
        <span>{zusatz}</span>
      </div>
    </header>
  )
}
