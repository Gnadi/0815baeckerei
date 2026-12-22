import { useTranslation } from 'react-i18next'
import type { BaeckereiSeite, Warenkorb } from '../shared/typen'

/**
 * Was in einer Bestellung oder einem Abo steht, aber gerade nicht auf dem Zettel (pausiert oder
 * herausgenommen). Der Server lässt es in der bisherigen Menge drin – ohne diese Liste fiele es
 * still weg, sobald jemand nur das Lieferfenster ändert.
 */
export function NichtAufDemZettel({ seite, korb, namen, entfernen }: {
  seite: BaeckereiSeite; korb: Warenkorb; namen: Map<string, string>; entfernen: (pid: string) => void
}) {
  const { t } = useTranslation('shop')
  const weg = Object.entries(korb).filter(([pid]) => !seite.produkte.some((p) => p.id === pid))
  if (weg.length === 0) return null
  return (
    <div className="feld">
      <p className="feld-hilfe">{t('bestellung.nichtAufZettel')}</p>
      <ul className="einfache-liste">
        {weg.map(([pid, menge]) => (
          <li key={pid}>
            {menge}× {namen.get(pid) ?? pid}{' '}
            <button type="button" className="link-knopf" onClick={() => entfernen(pid)}>
              {t('bestellung.entfernen', { name: namen.get(pid) ?? pid })}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Lieferfenster. Gibt es das gespeicherte nicht mehr, steht eine leere Pflichtauswahl mit Hinweis
 * da – statt still die erste Option anzuzeigen und beim Speichern „zeit-ungueltig“ zu bekommen.
 */
export function Lieferfenster({ fenster, zeit, setZeit, bisher }: {
  fenster: string[]; zeit: string; setZeit: (z: string) => void; bisher: string
}) {
  const { t } = useTranslation('shop')
  const weg = !fenster.includes(bisher)
  return (
    <label className="feld">
      <span>{t('bestellung.zeit')}</span>
      <select required value={fenster.includes(zeit) ? zeit : ''} onChange={(e) => setZeit(e.target.value)}>
        {weg && <option value="" disabled>{t('bestellung.zeitWeg', { zeit: bisher })}</option>}
        {fenster.map((z) => <option key={z} value={z}>{z}</option>)}
      </select>
      {weg && <small className="feld-hilfe">{t('bestellung.zeitWegHilfe', { zeit: bisher })}</small>}
    </label>
  )
}
