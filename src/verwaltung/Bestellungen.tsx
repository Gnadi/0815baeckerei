import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { useLocale } from '../i18n/useLocale'
import { Fehler } from '../components/Fehler'
import { bestellungStornieren, ladeBestellungen, setzeStatus } from '../services/bestellungen'
import { fehlerCode } from '../services/fehlergrund'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import { nachTour, type VerwalteteBestellung } from '../services/pruefeBestellung'
import { datumKurz, datumLang, euro } from '../shared/format'
import { STATUS_DER_BAECKEREI, type BestellStatus } from '../shared/bestellung'
import { istGeschlossen } from '../shared/liefertage'
import { tagSchluessel, wandzeit } from '../shared/zeit'
import { Eintragen } from './Eintragen'
import { herunterladen } from '../lib/herunterladen'
import { lieferscheinBestellungen, produktion } from '../lib/produktion'
import { ladeAbos, type VerwaltetesAbo } from '../services/abos'
import { ladeProdukte, type GespeichertesProdukt } from '../services/sortiment'
import { Lieferscheine } from './Lieferscheine'
import { Produktionsliste } from './Produktionsliste'
import { alsCsv } from '../lib/tour'
import { teileAuf } from '../lib/touren'
import { TourAnsicht, useTourName } from './TourAnsicht'
import { useLagen } from './useLagen'

type Ansicht = 'liste' | 'produktion' | 'tour' | 'packzettel' | 'lieferscheine'
const STATUS = STATUS_DER_BAECKEREI

/**
 * Liefertage von gestern bis in zwei Wochen – gestern, falls noch etwas nachzutragen ist.
 * Geschlossene Tage bleiben in der Auswahl: Bestellungen von vor dem Eintragen der Schließzeit
 * müssen sich finden und stornieren lassen.
 */
/** Die Tage von gestern bis in zwei Wochen; `liefer` sagt, ob der Wochentag gerade beliefert wird. */
function fenster(liefertage: number[]): { d: Date; liefer: boolean }[] {
  const heute = wandzeit(new Date())
  heute.setHours(0, 0, 0, 0)
  const tage: { d: Date; liefer: boolean }[] = []
  for (let i = -1; i <= 14; i++) {
    const d = new Date(heute)
    d.setDate(d.getDate() + i)
    tage.push({ d, liefer: liefertage.includes(d.getDay()) })
  }
  return tage
}

const tageZurAuswahl = (liefertage: number[]) => fenster(liefertage).filter((x) => x.liefer).map((x) => x.d)

/**
 * Tage, die kein Liefertag mehr sind, für die aber noch Bestellungen offen sind – etwa weil der Wochentag
 * gerade abgewählt wurde. Ohne sie würde die Bäckerei diese Bestellungen nirgends mehr sehen und
 * nicht ausliefern. Dasselbe gilt für Firmen: Ein Hotel kann montags beliefert werden, obwohl der Zettel nur
 * am Wochenende offen ist. Gelesen werden die Bestellungen selbst, weil die der Firmen nicht in der
 * (öffentlichen) Belegung stehen; an solchen Tagen sind es wenige.
 */
function useTageMitResten(baeckereiId: string, liefertage: number[]): Date[] {
  const [reste, setReste] = useState<Date[]>([])
  useEffect(() => {
    let aktiv = true
    const kandidaten = fenster(liefertage).filter((x) => !x.liefer).map((x) => x.d)
    Promise.all(kandidaten.map(async (d) => ((await ladeBestellungen(baeckereiId, tagSchluessel(d))).some((x) => x.status !== 'storniert') ? d : null)))
      .then((liste) => { if (aktiv) setReste(liste.filter((d): d is Date => d !== null)) })
      .catch((f: unknown) => { console.warn('Weitere Tage mit Bestellungen nicht geladen', f); if (aktiv) setReste([]) })
    return () => { aktiv = false }
  }, [baeckereiId, liefertage.join(',')])
  return reste
}

/**
 * Was Produktion und Lieferscheine über die Bestellungen hinaus brauchen: das Sortiment (Reihenfolge, Allergene) und
 * die Abos. Geladen erst, wenn eine der beiden Ansichten offen ist. `null` heißt: nicht da – das steht dann dort
 * auch, denn eine Backmenge ohne Abos oder ein Lieferschein ohne Allergene sähe sonst vollständig aus.
 */
function useZutaten(baeckereiId: string, gebraucht: boolean, runde: number) {
  const [zutaten, setZutaten] = useState<{ produkte: GespeichertesProdukt[] | null; abos: VerwaltetesAbo[] | null } | null>(null)
  useEffect(() => {
    if (!gebraucht) return
    let aktiv = true
    const oderNull = <T,>(p: Promise<T>) => p.catch((f: unknown) => { console.warn('Sortiment oder Abos nicht geladen', f); return null })
    Promise.all([oderNull(ladeProdukte(baeckereiId)), oderNull(ladeAbos(baeckereiId))]).then(([produkte, abos]) => { if (aktiv) setZutaten({ produkte, abos }) })
    return () => { aktiv = false }
  }, [baeckereiId, gebraucht, runde])
  return zutaten
}

/** So oft holt die Tour-Ansicht von heute den Stand der Zustellung. */
const TOUR_TAKT_MS = 60_000

export function Bestellungen({ b, aendere }: { b: VerwalteteBaeckerei; aendere: (teil: Partial<VerwalteteBaeckerei>) => void }) {
  const { t } = useTranslation('verwaltung')
  const { t: tc } = useTranslation('common')
  const loc = useLocale()
  const tourName = useTourName(b)
  const reste = useTageMitResten(b.id, b.einstellungen.liefertage)
  const tage = useMemo(
    () => [...tageZurAuswahl(b.einstellungen.liefertage), ...reste].sort((x, y) => x.getTime() - y.getTime()),
    [b.einstellungen.liefertage, reste],
  )
  const heute = tagSchluessel(wandzeit(new Date()))
  // Die E-Mail an die Bäckerei („neue Bestellung“) führt mit ?tag=2026-12-15 hierher: Dann ist gleich
  // dieser Liefertag offen. Ist er nicht in der Auswahl (zu weit weg), bleibt es beim nächsten.
  const [suche] = useSearchParams()
  const gewuenscht = suche.get('tag')
  const [tag, setTag] = useState(() => (
    tage.find((d) => gewuenscht && tagSchluessel(d) === gewuenscht)
    ?? tage.find((d) => tagSchluessel(d) >= heute) ?? tage[0]) ?? null)
  const selbstGewaehlt = useRef(false)
  // Auch wenn die Seite schon offen ist und ein weiterer Link aus einer E-Mail kommt.
  useEffect(() => {
    const d = gewuenscht ? tage.find((x) => tagSchluessel(x) === gewuenscht) : undefined
    if (d) setTag(d)
    // Tage nur mit Firmen kommen nach: Ist einer davon der nächste, soll er auch offen sein – außer jemand hat schon gewählt.
    else if (!selbstGewaehlt.current) setTag(tage.find((x) => tagSchluessel(x) >= heute) ?? tage[0] ?? null)
  }, [gewuenscht, tage, heute])
  const [ansicht, setAnsicht] = useState<Ansicht>('liste')
  const [liste, setListe] = useState<VerwalteteBestellung[] | null>(null)
  const [stand, setStand] = useState<Date | null>(null)
  /** Zählt „Neu laden“ mit: Dann kommen auch Sortiment und Abos frisch, nicht nur die Bestellungen. */
  const [runde, setRunde] = useState(0)
  const zutaten = useZutaten(b.id, ansicht === 'produktion' || ansicht === 'lieferscheine', runde)
  const [fehler, setFehler] = useState<string | null>(null)
  const [eintragen, setEintragen] = useState(false)
  const [eingetragen, setEingetragen] = useState(false)

  // Nur die Antwort der letzten Anfrage zählt: Klickt jemand schnell Freitag und dann Samstag an und kommt
  // Freitag zuletzt zurück, stünden sonst Freitags Bestellungen unter Samstag – in der Produktion und auf dem Lieferschein.
  const anfrage = useRef(0)
  const laden = async (d: Date) => {
    const nr = ++anfrage.current
    setListe(null)
    setFehler(null)
    try {
      const geladen = (await ladeBestellungen(b.id, tagSchluessel(d))).sort(nachTour)
      if (nr === anfrage.current) { setListe(geladen); setStand(wandzeit(new Date())) }
    } catch (f) {
      if (nr !== anfrage.current) return
      setFehler(fehlerCode(f))
      setListe([])
    }
  }

  // Neu laden, wenn ein anderer Tag gewählt wird; `laden` selbst ändert sich dabei nicht.
  useEffect(() => { if (tag) laden(tag) }, [tag?.getTime()])

  // Ist die Tour von heute offen, kommt der Stand der Fahrer:innen (Fahrt.tsx) jede Minute nach, solange jemand
  // hinsieht. Leise: Die Liste bleibt stehen, und ein Fehler wartet einfach auf den nächsten Takt.
  const tourHeute = ansicht === 'tour' && tag !== null && tagSchluessel(tag) === heute
  useEffect(() => {
    if (!tourHeute) return
    const nachladen = async () => {
      if (document.visibilityState !== 'visible') return
      const nr = anfrage.current
      try {
        const neu = (await ladeBestellungen(b.id, heute)).sort(nachTour)
        if (nr !== anfrage.current) return
        setListe((alt) => alt && neu)
        // Die Produktion rechnet mit derselben Liste und zeigt, von wann sie ist.
        setStand(wandzeit(new Date()))
      } catch (f) { console.warn('Stand der Tour nicht geladen', f) }
    }
    const takt = setInterval(nachladen, TOUR_TAKT_MS)
    document.addEventListener('visibilitychange', nachladen)
    return () => {
      clearInterval(takt)
      document.removeEventListener('visibilitychange', nachladen)
    }
  }, [tourHeute, heute, b.id])

  // Die Tage laufen mobil in einer Zeile seitlich; der gewählte soll sichtbar sein.
  useEffect(() => {
    document.querySelector('.tage-leiste .aktiv')?.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [tag])

  const offen = useMemo(() => (liste ?? []).filter((x) => x.status !== 'storniert'), [liste])
  const lagen = useLagen(b, offen)
  const summe = offen.reduce((s, x) => s + x.gesamt, 0)
  const stueck = offen.reduce((s, x) => s + x.positionen.reduce((n, p) => n + p.menge, 0), 0)

  const scheine = lieferscheinBestellungen(liste ?? [])
  // Wer keine Firmen beliefert, braucht die Ansicht nicht; wer sie offen hat und den Tag wechselt, soll sie behalten.
  const ansichten: Ansicht[] = ['liste', 'produktion', 'tour', 'packzettel', ...(scheine.length || ansicht === 'lieferscheine' ? ['lieferscheine' as const] : [])]

  const status = async (x: VerwalteteBestellung, neu: Exclude<BestellStatus, 'storniert'>) => {
    setFehler(null)
    try {
      await setzeStatus(x.id, neu)
      setListe((l) => l?.map((y) => (y.id === x.id ? { ...y, status: neu } : y)) ?? null)
    } catch (f) { setFehler(fehlerCode(f)) }
  }

  const stornieren = async (x: VerwalteteBestellung) => {
    if (!window.confirm(t('bestellungen.stornierenFrage', { nummer: x.nummer, name: x.kunde.name }))) return
    setFehler(null)
    try {
      await bestellungStornieren(x.id)
      setListe((l) => l?.map((y) => (y.id === x.id ? { ...y, status: 'storniert' } : y)) ?? null)
    } catch (f) { setFehler(fehlerCode(f)) }
  }

  const csvSpeichern = (l: VerwalteteBestellung[], tagText: string) => {
    const csv = alsCsv(l, t('bestellungen.spalten'), (k) => t(`bestellungen.${k}`))
    herunterladen(`bestellungen-${b.slug}-${tagText}.csv`, csv)
  }

  const nachEintrag = (tagText: string) => {
    setEintragen(false)
    setEingetragen(true)
    selbstGewaehlt.current = true
    const d = tage.find((x) => tagSchluessel(x) === tagText)
    if (!d) return
    if (tag && tagSchluessel(tag) === tagText) laden(d)
    else setTag(d)
  }
  const zu = (d: Date) => istGeschlossen(d, b.einstellungen)

  if (!tag) return <section className="verwaltung-abschnitt erster"><h2>{t('bestellungen.titel')}</h2><p>{t('bestellungen.keineTage')}</p></section>

  return (
    <section className="verwaltung-abschnitt erster bestellungen">
      <h2 className="nicht-drucken">{t('bestellungen.titel')}</h2>
      <div className="chips tage-leiste nicht-drucken" role="group" aria-label={t('bestellungen.tag')}>
        {tage.map((d) => {
          const aktiv = tagSchluessel(d) === tagSchluessel(tag)
          return (
            <button key={d.getTime()} type="button" className={aktiv ? 'aktiv' : ''} aria-pressed={aktiv} onClick={() => { selbstGewaehlt.current = true; setTag(d) }}>
              {datumKurz(d, loc)}{tagSchluessel(d) === heute ? ` · ${t('bestellungen.heute')}` : ''}{zu(d) ? ` · ${t('bestellungen.geschlossen')}` : ''}
            </button>
          )
        })}
      </div>

      <div className="nicht-drucken eintragen-bereich">
        {eintragen
          ? <Eintragen b={b} fertig={nachEintrag} abbrechen={() => setEintragen(false)} />
          : <button type="button" className="knopf klein leise" onClick={() => { setEintragen(true); setEingetragen(false) }}>{t('eintragen.oeffnen')}</button>}
        {eingetragen && !eintragen && <p className="erfolg" role="status">{t('eintragen.erfolg')}</p>}
      </div>

      {ansicht !== 'lieferscheine' && <h3 className="nur-drucken">{t(`bestellungen.ansichten.${ansicht}`)} · {datumLang(tag, loc)}</h3>}
      {liste === null ? <p className="hand kuli" role="status">{tc('laedt')}</p> : (
        <p className={`bestellungen-summe ${ansicht === 'lieferscheine' || ansicht === 'produktion' ? 'nicht-drucken' : ''}`}>
          {t('bestellungen.summe', { count: offen.length, stueck, betrag: euro(summe, loc) })}
        </p>
      )}

      <div className="chips nicht-drucken" role="group" aria-label={t('bestellungen.ansicht')}>
        {ansichten.map((a) => (
          <button key={a} type="button" className={ansicht === a ? 'aktiv' : ''} aria-pressed={ansicht === a} onClick={() => setAnsicht(a)}>
            {t(`bestellungen.ansichten.${a}`)}
          </button>
        ))}
        <button type="button" className="drucken" onClick={() => window.print()}>{t('bestellungen.drucken')}</button>
        <button type="button" className="drucken" disabled={!liste?.length} onClick={() => liste && csvSpeichern(liste, tagSchluessel(tag))}>{t('bestellungen.csv')}</button>
      </div>

      <Fehler code={fehler} />

      {liste && liste.length === 0 && ansicht !== 'produktion' && ansicht !== 'lieferscheine' && <p className="feld-hilfe">{t('bestellungen.leer')}</p>}

      {liste && liste.length > 0 && ansicht === 'liste' && (
        <ol className="bestell-liste">
          {liste.map((x) => (
            <li key={x.id} className={`bestell-karte status-${x.status}`}>
              <div className="bestell-kopf">
                <strong>{x.zeit}</strong> · {x.kunde.name} <span className="bestell-nr">{x.nummer}</span>
                {x.firma && <span className="abzeichen">{t('bestellungen.firma')}</span>}
                {x.ausserhalbGebiet && <span className="abzeichen">{t('bestellungen.ausserhalb')}</span>}
                {x.eingetragen && <span className="abzeichen">{t('bestellungen.eingetragen')}</span>}
                {x.status === 'storniert' && <span className="abzeichen">{t('bestellungen.status.storniert')}</span>}
              </div>
              <p>{x.adresse.strasse} {x.adresse.hausnummer}{x.adresse.stock && `/${x.adresse.stock}`}, {x.adresse.plz}{x.kunde.telefon && ` · ${x.kunde.telefon}`}</p>
              <p>{x.positionen.map((p) => `${p.menge}× ${p.name}`).join(', ')}</p>
              <p className="feld-hilfe">
                {euro(x.gesamt, loc)} · {t(`bestellungen.zahlung.${x.zahlung}`)}{x.hinweis && ` · ${tc('zitat', { text: x.hinweis })}`}
              </p>
              {x.status !== 'storniert' && (
                <div className="knopf-reihe status-reihe" role="group" aria-label={t('bestellungen.statusVon', { nummer: x.nummer, name: x.kunde.name })}>
                  {STATUS.map((s) => (
                    <button key={s} type="button" className={`knopf klein ${x.status === s ? '' : 'leise'}`} aria-pressed={x.status === s} onClick={() => status(x, s)}>
                      {t(`bestellungen.status.${s}`)}
                    </button>
                  ))}
                  {x.status !== 'geliefert' && (
                    <button type="button" className="link-knopf gefahr" onClick={() => stornieren(x)}>{t('bestellungen.stornieren')}</button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ol>
      )}

      {liste && !fehler && ansicht === 'produktion' && (zutaten && stand ? (
        <Produktionsliste
          p={produktion(tag, stand, b.einstellungen, liste, zutaten.abos ?? [], (zutaten.produkte ?? []).map((p) => p.id))}
          stand={stand} ohneAbos={zutaten.abos === null} neuLaden={() => { setRunde((n) => n + 1); laden(tag) }}
        />
      ) : <p className="hand kuli" role="status">{tc('laedt')}</p>)}

      {liste && !fehler && ansicht === 'lieferscheine' && (zutaten && stand
        ? <Lieferscheine b={b} tag={tag} stand={stand} bestellungen={scheine} produkte={zutaten.produkte} />
        : <p className="hand kuli" role="status">{tc('laedt')}</p>)}

      {liste && offen.length > 0 && ansicht === 'tour' && <TourAnsicht b={b} aendere={aendere} tag={tag} offen={offen} lagen={lagen} />}

      {liste && offen.length > 0 && ansicht === 'packzettel' && (
        <div className="packzettel-raster">
          {/* In Fahrtreihenfolge, damit die Sackerl gleich richtig ins Auto kommen. */}
          {teileAuf(offen, b.touren, lagen.lagen).flatMap((teil) => teil.halte.map((x) => (
            <article key={x.id} className="packzettel">
              <header><strong>{x.zeit}</strong><span>{x.nummer}</span></header>
              {b.touren.length > 0 && <p>{tourName(teil)}</p>}
              <p className="packzettel-name">{x.kunde.name}</p>
              <p>{x.adresse.strasse} {x.adresse.hausnummer}{x.adresse.stock && `/${x.adresse.stock}`}, {x.adresse.plz}</p>
              <ul>{x.positionen.map((p) => <li key={p.id}>{p.menge}× {p.name}</li>)}</ul>
              <p><strong>{euro(x.gesamt, loc)}</strong> · {t(`bestellungen.zahlung.${x.zahlung}`)}</p>
              {x.hinweis && <p className="packzettel-hinweis">{tc('zitat', { text: x.hinweis })}</p>}
            </article>
          )))}
        </div>
      )}
    </section>
  )
}
