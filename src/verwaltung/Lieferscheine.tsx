import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Haken } from '../components/Kreis'
import { useLocale } from '../i18n/useLocale'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import type { VerwalteteBestellung } from '../services/pruefeBestellung'
import type { GespeichertesProdukt } from '../services/sortiment'
import { datumKurz, euro, uhr } from '../shared/format'
import { ausWandText } from '../shared/zeit'

/**
 * Ein Lieferschein je Firma und Lieferort, gedruckt je eine Seite. Er begleitet die Ware und ist keine Rechnung;
 * die stellt die Bäckerei selbst aus. Die Nummer ist die der Bestellung, damit beide zusammenfinden.
 */
export function Lieferscheine({ b, tag, stand, bestellungen, produkte }: {
  b: VerwalteteBaeckerei; tag: Date; stand: Date; bestellungen: VerwalteteBestellung[]; produkte: GespeichertesProdukt[] | null
}) {
  const { t } = useTranslation('verwaltung')
  const { t: tc } = useTranslation('common')
  const loc = useLocale()
  // Ohne Preise als Vorgabe: Den Schein unterschreibt oft, wer die Ware annimmt, und nicht, wer sie bezahlt.
  const [preise, setPreise] = useState(false)
  const [nur, setNur] = useState<string | null>(null)
  const allergene = new Map(produkte?.map((p) => [p.id, p.allergene]))
  const k = b.kontakt
  const anschrift = [k.strasse, [k.plz, k.ort].filter(Boolean).join(' ')].filter(Boolean).join(', ')

  // Erst wenn die anderen ausgeblendet sind, darf der Druck starten. Danach gilt wieder alles: Strg+P druckt den ganzen Tag.
  useEffect(() => {
    if (!nur) return
    const fertig = () => setNur(null)
    window.addEventListener('afterprint', fertig)
    window.print()
    return () => window.removeEventListener('afterprint', fertig)
  }, [nur])

  if (bestellungen.length === 0) return <p className="feld-hilfe">{t('bestellungen.lieferschein.leer')}</p>

  return (
    <div className="lieferscheine">
      <div className="nicht-drucken lieferscheine-wahl">
        <p className="feld-hilfe">{t('bestellungen.lieferschein.anzahl', { count: bestellungen.length })}</p>
        <label className="ankreuzen">
          <input type="checkbox" checked={preise} onChange={(e) => setPreise(e.target.checked)} />
          <Haken an={preise} />
          <span>{t('bestellungen.lieferschein.preise')}</span>
        </label>
        {produkte === null && <p className="fehlermeldung" role="alert">{t('bestellungen.lieferschein.ohneAllergene')}</p>}
      </div>
      {bestellungen.map((x) => {
        const schluss = x.status === 'neu' ? ausWandText(x.bestellschluss) : null
        return (
          <article key={x.id} className={`lieferschein ${nur && nur !== x.id ? 'nicht-drucken' : ''}`}>
            {schluss && schluss > stand && <p className="produktion-offen nicht-drucken">{t('bestellungen.lieferschein.offen', { wann: `${datumKurz(schluss, loc)}, ${uhr(schluss, loc)}` })}</p>}
            <header>
              <div>
                <strong>{b.stammdaten.name}</strong>
                {k.firma && k.firma !== b.stammdaten.name && <span>{k.firma}</span>}
                <span>{anschrift || b.stammdaten.ort}</span>
                <span>{[k.telefon, k.email].filter(Boolean).join(' · ')}</span>
                {k.uid && <span>{t('bestellungen.lieferschein.uid', { uid: k.uid })}</span>}
              </div>
              <div className="lieferschein-titel">
                <h3>{t('bestellungen.lieferschein.titel')}</h3>
                <span>{t('bestellungen.lieferschein.nummer', { nummer: x.nummer })}</span>
              </div>
            </header>
            <dl>
              <div><dt>{t('bestellungen.lieferschein.kunde')}</dt><dd>{x.firma?.name}</dd></div>
              <div><dt>{t('bestellungen.lieferschein.lieferort')}</dt><dd>{x.firma?.ort && <>{x.firma.ort}<br /></>}{x.adresse.strasse} {x.adresse.hausnummer}{x.adresse.stock && `/${x.adresse.stock}`}, {x.adresse.plz}</dd></div>
              {/* Mit Jahr: Lieferscheine werden abgeheftet. */}
              <div><dt>{t('bestellungen.lieferschein.liefertag')}</dt><dd>{tag.toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}<br />{t('bestellungen.lieferschein.ab', { zeit: x.zeit })}</dd></div>
              {x.hinweis && <div><dt>{t('bestellungen.lieferschein.hinweis')}</dt><dd>{x.hinweis}</dd></div>}
            </dl>
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('bestellungen.lieferschein.menge')}</th>
                  <th scope="col">{t('bestellungen.lieferschein.gebaeck')}</th>
                  <th scope="col">{t('bestellungen.lieferschein.allergene')}</th>
                  {preise && <><th scope="col" className="zahl">{t('bestellungen.lieferschein.einzelpreis')}</th><th scope="col" className="zahl">{t('bestellungen.lieferschein.betrag')}</th></>}
                </tr>
              </thead>
              <tbody>
                {x.positionen.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.menge.toLocaleString(loc)}</strong></td>
                    <td>{p.name}</td>
                    {/* Was nicht (mehr) im Sortiment steht, ist nicht frei von Allergenen, sondern unbekannt. */}
                    <td>{allergene.get(p.id)?.map((a) => tc(`allergene.${a}`)).join(', ') ?? t('bestellungen.lieferschein.allergeneUnbekannt')}</td>
                    {preise && <><td className="zahl">{euro(p.preis, loc)}</td><td className="zahl">{euro(p.preis * p.menge, loc)}</td></>}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="lieferschein-summe">
              <span>{t('bestellungen.lieferschein.stueck', { menge: x.positionen.reduce((s, p) => s + p.menge, 0).toLocaleString(loc) })}</span>
              {preise && <strong>{euro(x.gesamt, loc)} <small>{t('bestellungen.lieferschein.inklusive')}</small></strong>}
            </p>
            <p className="lieferschein-unterschrift">{t('bestellungen.lieferschein.uebernommen')}</p>
            <p className="feld-hilfe">{t('bestellungen.lieferschein.keineRechnung')}</p>
            {bestellungen.length > 1 && <p className="nicht-drucken"><button type="button" className="knopf klein leise" onClick={() => setNur(x.id)}>{t('bestellungen.lieferschein.nurDieser')}</button></p>}
          </article>
        )
      })}
    </div>
  )
}
