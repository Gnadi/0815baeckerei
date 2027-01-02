import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { FARBEN, Kachel, Legende, Meter } from '../components/Diagramme'
import { useLocale } from '../i18n/useLocale'
import { eimerListe, fensterFuer, inSpanne, jeFirma, kennzahlen, ohneFirmen, planung, verlauf, veraenderung } from '../lib/auswertung'
import { ladeAbos, type VerwaltetesAbo } from '../services/abos'
import { ladeBestellungenZeitraum } from '../services/bestellungen'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import type { VerwalteteBestellung } from '../services/pruefeBestellung'
import { datumKurz, euro } from '../shared/format'
import { ausSchluessel, tagSchluessel, wandzeit } from '../shared/zeit'
import { massWert, prozent, zahlFormat } from './Auswertung'

/**
 * Oben in der Übersicht: was die nächsten Liefertage bringen (zum Backen) und wie die letzten vier
 * Wochen liefen. Die Tiefe steckt im Reiter „Auswertung“. Geladen wird einmal: zwölf Wochen zurück
 * für die Verlaufslinien, zwei Wochen voraus für die Planung.
 */
export function AufEinenBlick({ b }: { b: VerwalteteBaeckerei }) {
  const { t } = useTranslation('verwaltung')
  const loc = useLocale()
  const zahl = zahlFormat(loc)
  const [daten, setDaten] = useState<{ bestellungen: VerwalteteBestellung[]; abos: VerwaltetesAbo[] } | null | 'fehler'>(null)
  const heute = useMemo(() => wandzeit(new Date()), [])

  useEffect(() => {
    const von = fensterFuer('12w', heute).jetzt.von
    const bis = tagSchluessel(new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() + 21))
    Promise.all([ladeBestellungenZeitraum(b.id, von, bis), ladeAbos(b.id)])
      .then(([bestellungen, abos]) => setDaten({ bestellungen, abos }))
      .catch((f) => { console.error('Übersicht nicht geladen', f); setDaten('fehler') })
  }, [b.id, heute])

  if (daten === null) return <section className="verwaltung-abschnitt erster"><h2>{t('blick.titel')}</h2><p className="hand kuli">…</p></section>
  if (daten === 'fehler') return <section className="verwaltung-abschnitt erster"><h2>{t('blick.titel')}</h2><p className="fehlermeldung">{t('blick.fehler')}</p></section>

  const plan = planung(heute, b.einstellungen, daten.bestellungen, daten.abos, 5)
  const vier = fensterFuer('4w', heute)
  const zwoelf = fensterFuer('12w', heute)
  // Die Kacheln zeigen die Haushalte, Firmen stehen darunter in einer Zeile.
  const haushalte = ohneFirmen(daten.bestellungen)
  const firmen = jeFirma(daten.bestellungen.filter((x) => inSpanne(x.liefertag, vier.jetzt)))
  const jetzt = kennzahlen(haushalte.filter((x) => inSpanne(x.liefertag, vier.jetzt)))
  const vorher = kennzahlen(haushalte.filter((x) => inSpanne(x.liefertag, vier.davor)))
  const wochen = verlauf(haushalte.filter((x) => inSpanne(x.liefertag, zwoelf.jetzt)), eimerListe(zwoelf.jetzt, 'woche'), 'woche')
  const vergleich = t('blick.vsDavor')

  return (
    <section className="verwaltung-abschnitt erster blick">
      <h2>{t('blick.titel')}</h2>

      <h3>{t('blick.planTitel')}</h3>
      <p className="feld-hilfe">{t('blick.planText')}</p>
      {plan.some((p) => p.kapazitaet > 0) && <Legende reihen={[{ name: t('blick.bestellt'), farbe: FARBEN.eins }, { name: t('blick.ausAbos'), farbe: FARBEN.zwei }]} />}
      <ul className="planung">
        {plan.map((p) => {
          const d = ausSchluessel(p.tag)!
          const istHeute = p.tag === tagSchluessel(heute)
          return (
            <li key={p.tag} className={p.geschlossen ? 'zu' : ''}>
              <details>
                <summary>
                  <span className="plan-tag">{datumKurz(d, loc)}{istHeute && <small> · {t('bestellungen.heute')}</small>}</span>
                  {p.geschlossen ? <span className="plan-zahlen">{t('blick.geschlossen')}</span> : (
                    <>
                      {/* Ohne Begrenzung (kapazitaet 0) gibt es nichts, woran ein Balken sich messen ließe. */}
                      {p.kapazitaet > 0 && !p.nurFirmen && (
                        <Meter
                          anteil={p.sackerl / p.kapazitaet} zweiter={p.ausAbos.sackerl / p.kapazitaet}
                          beschriftung={t('blick.meter', { sackerl: p.sackerl, abos: p.ausAbos.sackerl, kapazitaet: p.kapazitaet })}
                        />
                      )}
                      <span className="plan-zahlen">
                        {p.nurFirmen ? null : p.kapazitaet > 0
                          ? t('blick.zahlen', { count: p.stueck, sackerl: p.sackerl, kapazitaet: p.kapazitaet, stueck: zahl(p.stueck) })
                          : t('blick.zahlenOhneGrenze', { count: p.stueck, sackerl: p.sackerl, stueck: zahl(p.stueck) })}
                        {p.ausAbos.sackerl > 0 && <small> {t('blick.plusAbos', { sackerl: p.ausAbos.sackerl, stueck: zahl(p.ausAbos.stueck) })}</small>}
                        {p.firmen.bestellungen > 0 && <small> {t(p.nurFirmen ? 'blick.nurFirmen' : 'blick.plusFirmen', { count: p.firmen.bestellungen, stueck: zahl(p.firmen.stueck) })}</small>}
                      </span>
                    </>
                  )}
                </summary>
                {!p.geschlossen && (p.gebaeck.length === 0 ? <p className="feld-hilfe">{t('blick.nochNichts')}</p> : (
                  <ul className="plan-gebaeck">
                    {p.gebaeck.map((g) => <li key={g.id}><span>{g.name}</span><strong>{zahl(g.menge)}</strong></li>)}
                  </ul>
                ))}
              </details>
            </li>
          )
        })}
      </ul>
      <p className="feld-hilfe">{t('blick.planHinweis')} <Link to="/verwaltung/bestellungen">{t('blick.zuBestellungen')}</Link></p>

      <h3>{t('blick.wochenTitel')}</h3>
      <div className="kacheln">
        <Kachel titel={t('auswertung.k.umsatz')} wert={euro(jetzt.umsatz, loc)} delta={veraenderung(jetzt.umsatz, vorher.umsatz)} vergleich={vergleich} verlauf={wochen.map((w) => massWert(w, 'umsatz'))} />
        <Kachel titel={t('auswertung.k.bestellungen')} wert={zahl(jetzt.bestellungen)} delta={veraenderung(jetzt.bestellungen, vorher.bestellungen)} vergleich={vergleich} verlauf={wochen.map((w) => massWert(w, 'bestellungen'))} />
        <Kachel titel={t('auswertung.k.schnitt')} wert={euro(jetzt.schnitt, loc)} delta={veraenderung(jetzt.schnitt, vorher.schnitt)} vergleich={vergleich} />
        <Kachel titel={t('auswertung.k.stamm')} wert={prozent(jetzt.stammAnteil)} zusatz={t('blick.abos', { count: daten.abos.filter((a) => a.status === 'aktiv').length })} />
      </div>
      {firmen.length > 0 && (
        <p className="feld-hilfe">{t('blick.firmen', { bestellungen: zahl(firmen.reduce((s, f) => s + f.bestellungen, 0)), betrag: euro(firmen.reduce((s, f) => s + f.umsatz, 0), loc) })}</p>
      )}
      <p><Link className="knopf leise" to="/verwaltung/auswertung">{t('blick.mehr')}</Link></p>
    </section>
  )
}
