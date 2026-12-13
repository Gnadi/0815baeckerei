import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { BereitPunkt } from './bereit'

/**
 * „Bereit für Bestellungen?“ Solange etwas fehlt, steht diese Karte ganz oben und lässt sich nicht
 * übersehen: Fortschritt, jeder offene Schritt mit einem Knopf, der direkt dorthin führt. Ist alles da,
 * bleibt eine ruhige Bestätigung (`punkte` auch dann anklickbar, um etwas zu ändern).
 */
export function Einrichtung({ punkte, erste }: { punkte: BereitPunkt[]; erste?: boolean }) {
  const { t } = useTranslation('verwaltung')
  const fertig = punkte.filter((p) => p.ok).length
  const alles = fertig === punkte.length
  return (
    <section className={`verwaltung-abschnitt einrichtung ${alles ? 'fertig' : 'offen'} ${erste ? 'erster' : ''}`} aria-labelledby="einrichtung-titel">
      <div className="einrichtung-kopf">
        <h2 id="einrichtung-titel">{alles ? t('bereit.alles') : t('bereit.titel')}</h2>
        {!alles && <p className="einrichtung-zahl">{t('bereit.fortschritt', { fertig, gesamt: punkte.length })}</p>}
      </div>
      {!alles && (
        <>
          <p className="einrichtung-text">{t('bereit.offenText', { count: punkte.length - fertig })}</p>
          <div className="einrichtung-balken" role="progressbar" aria-valuemin={0} aria-valuemax={punkte.length} aria-valuenow={fertig}>
            <span style={{ width: `${(fertig / punkte.length) * 100}%` }} />
          </div>
        </>
      )}
      <ul className="bereit-liste">
        {punkte.map((p) => (
          <li key={p.schluessel} className={p.ok ? 'ok' : 'offen'}>
            <span className="punkt-text">{t(`bereit.${p.schluessel}`)}</span>
            <Link className={`knopf klein ${p.ok ? 'leise' : ''}`} to={p.zu}>{p.ok ? t('bereit.aendern') : t('bereit.erledigen')}</Link>
          </li>
        ))}
      </ul>
      {alles && <p className="feld-hilfe">{t('bereit.hinweis')}</p>}
    </section>
  )
}
