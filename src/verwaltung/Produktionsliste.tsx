import { useTranslation } from 'react-i18next'
import { useLocale } from '../i18n/useLocale'
import type { Produktion } from '../lib/produktion'
import { datumKurz, uhr } from '../shared/format'

/** Eine Seite für die Backstube: wie viel von allem, für wen, und was bis wann fertig sein muss. */
export function Produktionsliste({ p, stand, ohneAbos, neuLaden }: { p: Produktion; stand: Date; ohneAbos: boolean; neuLaden: () => void }) {
  const { t } = useTranslation('verwaltung')
  const loc = useLocale()
  const zahl = (n: number) => n.toLocaleString(loc)
  const wann = (d: Date) => `${datumKurz(d, loc)}, ${uhr(d, loc)}`
  // Eine Aufteilung lohnt sich nur, wenn es etwas aufzuteilen gibt: Wer nur Haushalte beliefert, sieht eine Spalte.
  const spalten = (['haushalte', 'firmen', 'abos'] as const).filter((s) => p.summe[s] > 0)
  const teile = spalten.length > 1 || p.summe.abos > 0 ? spalten : []

  return (
    <div className="produktion">
      {p.offenBis && <p className="produktion-offen" role="status">{t('bestellungen.produktion.offen', { wann: wann(p.offenBis) })}</p>}
      {ohneAbos && <p className="fehlermeldung" role="alert">{t('bestellungen.produktion.ohneAbos')}</p>}
      {p.zeilen.length === 0 ? <p className="feld-hilfe">{t('bestellungen.produktion.leer')}</p> : (
        <>
          <table className="produktion-tabelle">
            <thead>
              <tr>
                <th scope="col">{t('bestellungen.produktion.gebaeck')}</th>
                <th scope="col">{t('bestellungen.produktion.zusammen')}</th>
                {teile.map((s) => <th key={s} scope="col">{t(`bestellungen.produktion.${s}`)}</th>)}
              </tr>
            </thead>
            <tbody>
              {p.zeilen.map((z) => (
                <tr key={z.id}>
                  <th scope="row">{z.name}</th>
                  {/* Die Backmenge gleich neben dem Namen: Sie zählt vor dem Ofen, der Rest erklärt sie nur. */}
                  <td className="backen"><strong>{zahl(z.menge)}</strong></td>
                  {teile.map((s) => <td key={s}>{z[s] ? zahl(z[s]) : '–'}</td>)}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">{t('bestellungen.produktion.summe')}</th>
                <td>{zahl(p.summe.menge)}</td>
                {teile.map((s) => <td key={s}>{zahl(p.summe[s])}</td>)}
              </tr>
            </tfoot>
          </table>
          {p.summe.abos > 0 && <p className="feld-hilfe">{t('bestellungen.produktion.abosHinweis')}</p>}
          <h3>{t('bestellungen.produktion.fertig')}</h3>
          <dl className="produktion-zeiten">
            {p.fertig.map((f) => (
              <div key={f.zeit}>
                <dt>{t('bestellungen.produktion.ab', { zeit: f.zeit })}</dt>
                <dd>{f.gebaeck.map((g) => `${zahl(g.menge)}×\u00a0${g.name}`).join(', ')}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      {/* Steht auch auf dem Ausdruck: Zwei Zettel in der Backstube, und nur so weiß man, welcher gilt. */}
      <p className="feld-hilfe">{t('bestellungen.produktion.stand', { wann: wann(stand) })} <button type="button" className="link-knopf nicht-drucken" onClick={neuLaden}>{t('bestellungen.produktion.neuLaden')}</button></p>
    </div>
  )
}
