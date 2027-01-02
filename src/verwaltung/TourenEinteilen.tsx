import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Fehler } from '../components/Fehler'
import { MAX_TOUREN, MAX_TOURNAME, offeneStrassen, setzeStrasse, verschiebeStrasse, type Tour } from '../lib/touren'
import { speichereTouren } from '../services/baeckereien'
import { fehlerCode } from '../services/fehlergrund'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import type { VerwalteteBestellung } from '../services/pruefeBestellung'

/**
 * Touren anlegen und die Straßen in Fahrtreihenfolge bringen. Neue Straßen kommen aus den Bestellungen des gewählten
 * Tages, damit niemand sie abtippen muss. Pfeile statt Ziehen: Das geht auch mit Daumen und Tastatur.
 */
export function TourenEinteilen({ b, aendere, bestellungen, fertig }: {
  b: VerwalteteBaeckerei
  aendere: (teil: Partial<VerwalteteBaeckerei>) => void
  bestellungen: VerwalteteBestellung[]
  fertig: () => void
}) {
  const { t } = useTranslation('verwaltung')
  const neueTour = (nr: number): Tour => ({ id: `t-${Date.now().toString(36)}-${nr}`, name: t('tour.neuerName', { nr }), strassen: [] })
  const [touren, setTouren] = useState<Tour[]>(() => (b.touren.length ? b.touren : [neueTour(1)]))
  const [fehler, setFehler] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const offen = offeneStrassen(bestellungen, touren)

  const speichern = async () => {
    setLaeuft(true)
    setFehler(null)
    try {
      aendere({ touren: await speichereTouren(b.id, touren) })
      fertig()
    } catch (f) {
      setFehler(fehlerCode(f))
      setLaeuft(false)
    }
  }

  const loeschen = (tour: Tour) => {
    if (tour.strassen.length && !window.confirm(t('tour.loeschenFrage', { name: tour.name }))) return
    setTouren((alt) => alt.filter((x) => x.id !== tour.id))
  }

  const wohin = (strasse: string, jetzt: string) => (
    <select className="tour-wahl" value={jetzt} aria-label={t('tour.wohin', { strasse })} onChange={(e) => setTouren((alt) => setzeStrasse(alt, strasse, e.target.value || null))}>
      <option value="">{t('tour.keine')}</option>
      {touren.map((x) => <option key={x.id} value={x.id}>{x.name || t('tour.ohneNamen')}</option>)}
    </select>
  )

  return (
    <section className="touren-einteilen nicht-drucken">
      <h3>{t('tour.einteilen')}</h3>
      <p className="feld-hilfe">{t(b.routeBerechnen ? 'tour.einteilenTextBerechnet' : 'tour.einteilenText')}</p>

      {offen.length > 0 && (
        <div className="tour-karte">
          <h4>{t('tour.offeneStrassen')}</h4>
          <ul>
            {offen.map((s) => (
              <li key={s.strasse}><span>{s.strasse} <small>{t('tour.halte', { count: s.halte })}</small></span>{wohin(s.strasse, '')}</li>
            ))}
          </ul>
        </div>
      )}

      {touren.map((tour) => (
        <div key={tour.id} className="tour-karte">
          <div className="tour-karte-kopf">
            <input type="text" value={tour.name} maxLength={MAX_TOURNAME} aria-label={t('tour.name')} onChange={(e) => setTouren((alt) => alt.map((x) => (x.id === tour.id ? { ...x, name: e.target.value } : x)))} />
            <button type="button" className="link-knopf gefahr" onClick={() => loeschen(tour)}>{t('tour.loeschen')}</button>
          </div>
          <ol>
            {tour.strassen.map((s, i) => (
              <li key={s}>
                <span>{s}</span>
                {!b.routeBerechnen && <span className="tour-pfeile">
                  <button type="button" disabled={i === 0} aria-label={t('tour.hinauf', { strasse: s })} onClick={() => setTouren((alt) => verschiebeStrasse(alt, tour.id, i, -1))}>↑</button>
                  <button type="button" disabled={i === tour.strassen.length - 1} aria-label={t('tour.hinunter', { strasse: s })} onClick={() => setTouren((alt) => verschiebeStrasse(alt, tour.id, i, 1))}>↓</button>
                </span>}
                {wohin(s, tour.id)}
              </li>
            ))}
          </ol>
          {tour.strassen.length === 0 && <p className="feld-hilfe">{t('tour.leer')}</p>}
          {offen.length > 0 && (
            <button type="button" className="link-knopf" onClick={() => setTouren((alt) => offen.reduce((l, s) => setzeStrasse(l, s.strasse, tour.id), alt))}>
              {t('tour.alleHierher', { count: offen.length })}
            </button>
          )}
        </div>
      ))}

      {touren.length < MAX_TOUREN && (
        <button type="button" className="link-knopf" onClick={() => setTouren((alt) => [...alt, neueTour(alt.length + 1)])}>{t('tour.neu')}</button>
      )}
      <Fehler code={fehler} />
      <div className="knopf-reihe">
        <button type="button" className="knopf" disabled={laeuft} onClick={speichern}>{t('tour.speichern')}</button>
        <button type="button" className="link-knopf" onClick={fertig}>{t('tour.abbrechen')}</button>
      </div>
    </section>
  )
}
