import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocale } from '../i18n/useFormat'
import { MAX_SCHLIESSZEITEN } from '../shared/bereinigen'
import { feiertagAm, kommendeFeiertage } from '../shared/feiertage'
import { datumKurz } from '../shared/format'
import { istGeschlossen } from '../shared/liefertage'
import type { Wochentag, Zeitraum } from '../shared/typen'
import { ausSchluessel, tagSchluessel, wandzeit } from '../shared/zeit'

interface Props {
  wert: Zeitraum[]
  setze: (neu: Zeitraum[]) => void
  liefertage: Wochentag[]
}

const sortiert = (z: Zeitraum[]) => [...z].sort((a, b) => a.von.localeCompare(b.von))

/**
 * Feiertage und Urlaub. Ein Zeitraum ist ein Tag oder mehrere am Stück; vorgeschlagen werden
 * die österreichischen Feiertage, die auf einen Liefertag fallen – liefern will an ihnen nicht jede.
 */
export function Schliesszeiten({ wert, setze, liefertage }: Props) {
  const { t } = useTranslation('verwaltung')
  const loc = useLocale()
  const heute = tagSchluessel(wandzeit(new Date()))
  const [von, setVon] = useState('')
  const [bis, setBis] = useState('')

  const text = (z: Zeitraum) => {
    const a = datumKurz(ausSchluessel(z.von)!, loc)
    const name = z.von === z.bis ? feiertagAm(z.von) : null
    if (z.von === z.bis) return name ? `${a} · ${t(`lieferung.feiertage.${name}`)}` : a
    return `${a} – ${datumKurz(ausSchluessel(z.bis)!, loc)}`
  }

  const neuOk = !!ausSchluessel(von) && von >= heute && (!bis || (!!ausSchluessel(bis) && bis >= von))
  const hinzufuegen = () => {
    if (!neuOk) return
    setze(sortiert([...wert, { von, bis: bis || von }]).slice(0, MAX_SCHLIESSZEITEN))
    setVon('')
    setBis('')
  }

  // Nur Feiertage an Liefertagen, die noch nicht in einer Schließzeit liegen.
  const vorschlaege = kommendeFeiertage(ausSchluessel(heute)!)
    .filter((f) => liefertage.includes(ausSchluessel(f.tag)!.getDay() as Wochentag) && !istGeschlossen(ausSchluessel(f.tag)!, { geschlossen: wert }))
  const feiertageEintragen = () =>
    setze(sortiert([...wert, ...vorschlaege.map((f) => ({ von: f.tag, bis: f.tag }))]).slice(0, MAX_SCHLIESSZEITEN))

  return (
    <fieldset className="kreis-gruppe schliesszeiten">
      <legend>{t('lieferung.geschlossen.titel')}</legend>
      {wert.length === 0 ? <p className="feld-hilfe">{t('lieferung.geschlossen.leer')}</p> : (
        <ul className="schliess-liste">
          {wert.map((z) => (
            <li key={`${z.von}-${z.bis}`}>
              <span>{text(z)}</span>
              <button type="button" className="link-knopf gefahr" onClick={() => setze(wert.filter((x) => x !== z))}>
                {t('lieferung.geschlossen.entfernen')}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="feld-reihe dreispaltig schliess-neu">
        <label className="feld">
          <span>{t('lieferung.geschlossen.von')}</span>
          <input type="date" min={heute} value={von} onChange={(ev) => setVon(ev.target.value)} />
        </label>
        <label className="feld">
          <span>{t('lieferung.geschlossen.bis')}</span>
          <input type="date" min={von || heute} value={bis} onChange={(ev) => setBis(ev.target.value)} />
        </label>
        <button type="button" className="knopf klein leise" disabled={!neuOk || wert.length >= MAX_SCHLIESSZEITEN} onClick={hinzufuegen}>
          {t('lieferung.geschlossen.hinzufuegen')}
        </button>
      </div>
      <p className="knopf-reihe">
        <button type="button" className="link-knopf" disabled={vorschlaege.length === 0} onClick={feiertageEintragen}>
          {vorschlaege.length ? t('lieferung.geschlossen.feiertage', { count: vorschlaege.length }) : t('lieferung.geschlossen.feiertageKeine')}
        </button>
      </p>
      <small className="feld-hilfe">{t('lieferung.geschlossen.hilfe')}</small>
    </fieldset>
  )
}
