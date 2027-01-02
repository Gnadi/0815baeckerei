import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Fehler } from '../components/Fehler'
import { useLocale } from '../i18n/useLocale'
import { aufstellungCsv, aufstellungen, ersterTag, monate, spanneVon, type Aufstellung } from '../lib/aufstellung'
import { herunterladen } from '../lib/herunterladen'
import { ladeFirmenBestellungen } from '../services/bestellungen'
import { fehlerCode } from '../services/fehlergrund'
import type { VerwalteteFirma } from '../services/firmen'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import { datumKurz, euro } from '../shared/format'
import { slugAus } from '../shared/subdomain'
import { ausSchluessel, tagSchluessel, wandzeit } from '../shared/zeit'
import { Briefkopf } from './Briefkopf'

/**
 * Am Monatsende schreibt die Bäckerei jeder Firma eine Rechnung. Hier steht, was darauf gehört: je Firma die Summen
 * nach Gebäck und jede Lieferung einzeln, zum Drucken und als CSV. Die Rechnung selbst entsteht woanders.
 */
export function Monatsaufstellung({ b, firmen }: { b: VerwalteteBaeckerei; firmen: VerwalteteFirma[] }) {
  const { t } = useTranslation('verwaltung')
  const { t: tc } = useTranslation('common')
  const loc = useLocale()
  const [jetzt] = useState(() => wandzeit(new Date()))
  const heute = tagSchluessel(jetzt)
  const auswahl = monate(jetzt)
  // Abgerechnet wird nach dem Monat, also steht der letzte fertige da.
  const [monat, setMonat] = useState(auswahl[1])
  const [liste, setListe] = useState<Aufstellung[] | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const [offen, setOffen] = useState<string | null>(null)

  useEffect(() => {
    let aktiv = true
    setListe(null)
    setFehler(null)
    const { von, bis } = spanneVon(monat)
    ladeFirmenBestellungen(b.id, von, bis)
      .then((x) => { if (aktiv) setListe(aufstellungen(x, heute)) })
      .catch((f: unknown) => { if (aktiv) setFehler(fehlerCode(f)) })
    return () => { aktiv = false }
  }, [b.id, monat, heute])

  const monatText = (m: string) => ersterTag(m).toLocaleDateString(loc, { month: 'long', year: 'numeric' })
  const csv = (was: Aufstellung[], name: string) => herunterladen(`aufstellung-${name}-${monat}.csv`, aufstellungCsv(was, t('firmen.aufstellung.spalten')))
  const mitLieferung = (liste ?? []).filter((a) => a.lieferungen.length > 0)

  return (
    <>
      <p className="feld-hilfe nicht-drucken">{t('firmen.aufstellung.text')}</p>
      <div className="monats-wahl nicht-drucken">
        <label className="feld">
          <span>{t('firmen.aufstellung.monat')}</span>
          <select value={monat} onChange={(e) => setMonat(e.target.value)}>
            {auswahl.map((m, i) => <option key={m} value={m}>{monatText(m)}{i === 0 && ` (${t('firmen.aufstellung.laeuft')})`}</option>)}
          </select>
        </label>
        {mitLieferung.length > 1 && <button type="button" className="knopf klein leise" onClick={() => csv(mitLieferung, slugAus(b.stammdaten.name) || 'firmen')}>{t('firmen.aufstellung.csvAlle')}</button>}
      </div>
      <Fehler code={fehler} />
      {liste === null && !fehler && <p className="hand kuli" role="status">{tc('laedt')}</p>}
      {liste?.length === 0 && <p className="feld-hilfe">{t('firmen.aufstellung.leer')}</p>}
      <ol className="bestell-liste">
        {(liste ?? []).map((a) => (
          <li key={a.firma.id} className={`bestell-karte ${offen === a.firma.id ? '' : 'nicht-drucken'}`}>
            <div className="aufstellung-karte nicht-drucken">
              <div className="bestell-kopf"><strong>{a.firma.name}</strong></div>
              <p>{t('firmen.aufstellung.zahlen', { count: a.lieferungen.length, stueck: a.stueck.toLocaleString(loc), betrag: euro(a.betrag, loc) })}</p>
              {a.geplant.lieferungen > 0 && <p className="feld-hilfe">{t('firmen.aufstellung.geplant', { count: a.geplant.lieferungen, betrag: euro(a.geplant.betrag, loc) })}</p>}
              {a.nichtAbgehakt > 0 && <p className="produktion-offen">{t('firmen.aufstellung.nichtAbgehakt', { count: a.nichtAbgehakt })}</p>}
              {a.lieferungen.length > 0 && (
                <div className="knopf-reihe">
                  <button type="button" className="knopf klein leise" aria-expanded={offen === a.firma.id} onClick={() => setOffen(offen === a.firma.id ? null : a.firma.id)}>{t(offen === a.firma.id ? 'firmen.aufstellung.schliessen' : 'firmen.aufstellung.ansehen')}</button>
                  {offen === a.firma.id && <button type="button" className="knopf klein leise" onClick={() => window.print()}>{t('firmen.aufstellung.drucken')}</button>}
                  <button type="button" className="knopf klein leise" onClick={() => csv([a], slugAus(a.firma.name) || a.firma.id)}>{t('firmen.aufstellung.csv')}</button>
                </div>
              )}
            </div>
            {offen === a.firma.id && a.lieferungen.length > 0 && <Blatt b={b} a={a} firma={firmen.find((f) => f.id === a.firma.id)} monat={monat} titel={monatText(monat)} heute={heute} />}
          </li>
        ))}
      </ol>
    </>
  )
}

/** Das Blatt einer Firma, so wie es gedruckt wird. */
function Blatt({ b, a, firma, monat, titel, heute }: { b: VerwalteteBaeckerei; a: Aufstellung; firma: VerwalteteFirma | undefined; monat: string; titel: string; heute: string }) {
  const { t } = useTranslation('verwaltung')
  const loc = useLocale()
  const { von, bis } = spanneVon(monat)
  const datum = (s: string) => ausSchluessel(s)!.toLocaleDateString(loc, { day: 'numeric', month: 'numeric', year: 'numeric' })
  return (
    <article className="lieferschein aufstellung">
      <Briefkopf b={b} titel={t('firmen.aufstellung.titel')} zusatz={titel} />
      <dl>
        <div>
          <dt>{t('firmen.aufstellung.kunde')}</dt>
          <dd>
            {/* Die Rechnungsadresse beginnt schon mit dem Namen, wie er auf der Rechnung stehen soll. */}
            <span className="mehrzeilig">{firma?.rechnungsadresse || a.firma.name}</span>
            {firma?.uid && <><br />{t('bestellungen.lieferschein.uid', { uid: firma.uid })}</>}
            {!firma?.rechnungsadresse && <small className="feld-hilfe nicht-drucken"><br />{t(firma ? 'firmen.aufstellung.keineAdresse' : 'firmen.aufstellung.geloescht')}</small>}
          </dd>
        </div>
        {/* Im laufenden Monat nur bis heute: Was noch kommt, ist nicht geliefert. */}
        <div><dt>{t('firmen.aufstellung.zeitraum')}</dt><dd>{t('firmen.aufstellung.vonBis', { von: datum(von), bis: datum(bis < heute ? bis : heute) })}</dd></div>
        {a.orte.length > 1 && a.orte.map((o) => (
          <div key={o.name}><dt>{o.name}</dt><dd>{t('firmen.aufstellung.ortZahlen', { count: o.lieferungen, betrag: euro(o.betrag, loc) })}</dd></div>
        ))}
      </dl>
      <h4>{t('firmen.aufstellung.jeGebaeck')}</h4>
      <table>
        <thead>
          <tr>
            <th scope="col">{t('firmen.aufstellung.gebaeck')}</th>
            <th scope="col" className="zahl">{t('firmen.aufstellung.stueck')}</th>
            <th scope="col" className="zahl">{t('firmen.aufstellung.preis')}</th>
            <th scope="col" className="zahl">{t('firmen.aufstellung.betrag')}</th>
          </tr>
        </thead>
        <tbody>
          {a.zeilen.map((z) => (
            <tr key={`${z.id}:${z.preis}`}><td>{z.name}</td><td className="zahl">{z.menge.toLocaleString(loc)}</td><td className="zahl">{euro(z.preis, loc)}</td><td className="zahl">{euro(z.betrag, loc)}</td></tr>
          ))}
        </tbody>
        <tfoot><tr><th scope="row">{t('firmen.aufstellung.summe')}</th><td className="zahl">{a.stueck.toLocaleString(loc)}</td><td /><td className="zahl">{euro(a.betrag, loc)}</td></tr></tfoot>
      </table>
      <h4>{t('firmen.aufstellung.jeLieferung')}</h4>
      <table>
        <thead>
          <tr>
            <th scope="col">{t('firmen.aufstellung.tag')}</th>
            <th scope="col">{t('firmen.aufstellung.nummer')}</th>
            {a.orte.length > 1 && <th scope="col">{t('firmen.aufstellung.ort')}</th>}
            <th scope="col" className="zahl">{t('firmen.aufstellung.stueck')}</th>
            <th scope="col" className="zahl">{t('firmen.aufstellung.betrag')}</th>
          </tr>
        </thead>
        <tbody>
          {a.lieferungen.map((x) => (
            <tr key={x.id}>
              <td className="fest">{datumKurz(ausSchluessel(x.liefertag)!, loc)}</td>
              <td className="fest">{x.nummer}</td>
              {a.orte.length > 1 && <td>{x.firma?.ort || `${x.adresse.strasse} ${x.adresse.hausnummer}`}</td>}
              <td className="zahl">{x.positionen.reduce((s, p) => s + p.menge, 0).toLocaleString(loc)}</td>
              <td className="zahl">{euro(x.gesamt, loc)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="feld-hilfe">{t('firmen.aufstellung.inklusive')} {t('firmen.aufstellung.keineRechnung')}</p>
    </article>
  )
}
