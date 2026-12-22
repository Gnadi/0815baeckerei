import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Haken } from '../components/Kreis'
import { useLocale } from '../i18n/useLocale'
import { Fehler } from '../components/Fehler'
import { betragFeld, datumKurz, uhr, wochentagKurz } from '../shared/format'
import { ladeAbos } from '../services/abos'
import { fehlerCode } from '../services/fehlergrund'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import { speichereEinstellungen } from '../services/sortiment'
import { normalZeit } from '../shared/bereinigen'
import { bestellschluss, naechsteLiefertage } from '../shared/liefertage'
import { tagSchluessel, wandzeit } from '../shared/zeit'
import { fensterAus, preisAus, pruefeEinstellungen } from '../shared/pruefen'
import type { Einstellungen, Wochentag, Zeitraum } from '../shared/typen'
import { Schliesszeiten } from './Schliesszeiten'

interface Props {
  b: VerwalteteBaeckerei
  aendere: (teil: Partial<VerwalteteBaeckerei>) => void
}

// Montag zuerst, wie man in Österreich die Woche liest.
const WOCHE: Wochentag[] = [1, 2, 3, 4, 5, 6, 0]
const LAENGEN = [15, 20, 30, 45, 60]

/** "6:30" → "06:30" für <input type="time">. */
const zweistellig = (z: string) => z.padStart(5, '0')
/** Ein Datum, dessen Wochentag `w` ist (für die Namen der Wochentage). */
const tagMit = (w: number) => new Date(2026, 10, 1 + w)

interface Entwurf {
  liefertage: Wochentag[]
  tageVorher: number
  schluss: string
  backbeginn: string
  von: string
  bis: string
  laenge: number
  gebuehr: string
  gratisAb: string
  /** Ob die Zahl der Bestellungen pro Liefertag begrenzt ist; sonst wird 0 („unbegrenzt“) gespeichert. */
  begrenzt: boolean
  kapazitaet: string
  plaetzeZeigen: boolean
  karte: boolean
  plz: string
  strassen: string
  vorausTage: number
  geschlossen: Zeitraum[]
}

function entwurfAus(e: Einstellungen, loc: string): Entwurf {
  return {
    liefertage: e.liefertage,
    tageVorher: e.bestellschluss.tageVorher,
    schluss: zweistellig(e.bestellschluss.uhrzeit),
    backbeginn: zweistellig(e.backbeginn),
    von: zweistellig(e.zeitfenster[0] ?? '6:30'),
    bis: zweistellig(e.zeitfenster[e.zeitfenster.length - 1] ?? '8:30'),
    laenge: e.fensterMinuten,
    gebuehr: betragFeld(e.liefergebuehr, loc),
    gratisAb: e.gratisAb === null ? '' : betragFeld(e.gratisAb, loc),
    begrenzt: e.kapazitaet > 0,
    kapazitaet: e.kapazitaet > 0 ? String(e.kapazitaet) : '30',
    plaetzeZeigen: e.plaetzeZeigen !== false,
    karte: e.kartenzahlung,
    plz: e.liefergebiet.plz.join(', '),
    strassen: e.liefergebiet.strassen.join('\n'),
    vorausTage: e.vorausTage,
    // Vorbei ist vorbei: Beim nächsten Speichern fallen vergangene Schließzeiten weg.
    geschlossen: e.geschlossen.filter((z) => z.bis >= tagSchluessel(wandzeit(new Date()))),
  }
}

function einstellungenAus(d: Entwurf): Einstellungen {
  return {
    liefertage: WOCHE.filter((w) => d.liefertage.includes(w)),
    bestellschluss: { tageVorher: d.tageVorher, uhrzeit: d.schluss ? normalZeit(d.schluss) : '' },
    backbeginn: d.backbeginn ? normalZeit(d.backbeginn) : '',
    zeitfenster: fensterAus(d.von, d.bis, d.laenge),
    fensterMinuten: d.laenge,
    liefergebuehr: preisAus(d.gebuehr || '0'),
    gratisAb: d.gratisAb.trim() ? preisAus(d.gratisAb) : null,
    // Begrenzt, aber leer oder 0: ungültig (NaN), nicht heimlich „unbegrenzt“.
    kapazitaet: d.begrenzt ? (Number(d.kapazitaet) || NaN) : 0,
    plaetzeZeigen: d.plaetzeZeigen,
    kartenzahlung: d.karte,
    liefergebiet: {
      plz: [...new Set(d.plz.split(/[,;\s]+/).map((p) => p.trim()).filter(Boolean))],
      strassen: [...new Set(d.strassen.split('\n').map((s) => s.trim()).filter(Boolean))],
    },
    vorausTage: d.vorausTage,
    geschlossen: d.geschlossen,
  }
}

export function LieferEinstellungen({ b, aendere }: Props) {
  const { t } = useTranslation('verwaltung')
  const loc = useLocale()
  const [d, setD] = useState<Entwurf>(() => entwurfAus(b.einstellungen, loc))
  const [zeigeProblem, setZeigeProblem] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  const [stand, setStand] = useState<'bereit' | 'laeuft' | 'gespeichert'>('bereit')
  const setze = <K extends keyof Entwurf>(k: K, v: Entwurf[K]) => { setD((alt) => ({ ...alt, [k]: v })); setStand('bereit') }

  // Abos je Wochentag: Wird ein Wochentag abgewählt, enden seine Abos (functions/src/abo.ts) – das soll
  // vor dem Speichern dastehen. Darf das Konto keine Abos lesen, gibt es eben keinen Hinweis.
  const [abosJeTag, setAbosJeTag] = useState<Map<number, number>>(() => new Map())
  useEffect(() => {
    let aktiv = true
    ladeAbos(b.id).then((abos) => {
      const m = new Map<number, number>()
      for (const a of abos) m.set(a.wochentag, (m.get(a.wochentag) ?? 0) + 1)
      if (aktiv) setAbosJeTag(m)
    }).catch((f: unknown) => console.warn('Abos für den Hinweis nicht geladen', f))
    return () => { aktiv = false }
  }, [b.id])
  const wegfallend = WOCHE.filter((w) => b.einstellungen.liefertage.includes(w) && !d.liefertage.includes(w) && (abosJeTag.get(w) ?? 0) > 0)
  const wegfallendeAbos = wegfallend.reduce<number>((n, w) => n + (abosJeTag.get(w) ?? 0), 0)

  const e = useMemo(() => einstellungenAus(d), [d])
  const problem = pruefeEinstellungen(e)
  const vorschau = problem ? [] : naechsteLiefertage(wandzeit(new Date()), e, 3)

  const absenden = async (ev: FormEvent) => {
    ev.preventDefault()
    setFehler(null)
    setZeigeProblem(!!problem)
    if (problem) return
    setStand('laeuft')
    try {
      await speichereEinstellungen(b.id, e)
      aendere({ einstellungen: e })
      setStand('gespeichert')
    } catch (f) {
      setFehler(fehlerCode(f))
      setStand('bereit')
    }
  }

  return (
    <form className="verwaltung-abschnitt erster" onSubmit={absenden}>
      <h2>{t('lieferung.titel')}</h2>

      <fieldset className="kreis-gruppe">
        <legend>{t('lieferung.tage')}</legend>
        <div className="tage-auswahl">
          {WOCHE.map((w) => (
            <label key={w} className="ankreuzen">
              <input type="checkbox" checked={d.liefertage.includes(w)} onChange={(ev) => setze('liefertage', ev.target.checked ? [...d.liefertage, w] : d.liefertage.filter((x) => x !== w))} />
              <Haken an={d.liefertage.includes(w)} />
              <span>{wochentagKurz(tagMit(w), loc)}</span>
            </label>
          ))}
        </div>
        {wegfallendeAbos > 0 && (
          <p className="feld-hilfe" role="status">
            {t('lieferung.abosEnden', { count: wegfallendeAbos, tage: wegfallend.map((w) => wochentagKurz(tagMit(w), loc)).join(', ') })}
          </p>
        )}
      </fieldset>

      <div className="feld-reihe zweispaltig">
        <label className="feld">
          <span>{t('lieferung.schluss')}</span>
          <select value={d.tageVorher} onChange={(ev) => setze('tageVorher', Number(ev.target.value))}>
            {[0, 1, 2, 3].map((n) => <option key={n} value={n}>{t(`lieferung.schlussTage.${n}`)}</option>)}
          </select>
        </label>
        <label className="feld">
          <span>{t('lieferung.um')}</span>
          <input type="time" required value={d.schluss} onChange={(ev) => setze('schluss', ev.target.value)} />
        </label>
      </div>

      <label className="feld halb">
        <span>{t('lieferung.backbeginn')}</span>
        <input type="time" required value={d.backbeginn} onChange={(ev) => setze('backbeginn', ev.target.value)} />
        <small className="feld-hilfe">{t('lieferung.backbeginnHilfe')}</small>
      </label>

      <fieldset className="kreis-gruppe">
        <legend>{t('lieferung.fenster')}</legend>
        <div className="feld-reihe dreispaltig">
          <label className="feld">
            <span>{t('lieferung.von')}</span>
            <input type="time" required value={d.von} onChange={(ev) => setze('von', ev.target.value)} />
          </label>
          <label className="feld">
            <span>{t('lieferung.bis')}</span>
            <input type="time" required value={d.bis} onChange={(ev) => setze('bis', ev.target.value)} />
          </label>
          <label className="feld">
            <span>{t('lieferung.laenge')}</span>
            <select value={d.laenge} onChange={(ev) => setze('laenge', Number(ev.target.value))}>
              {LAENGEN.map((n) => <option key={n} value={n}>{t('lieferung.minuten', { n })}</option>)}
            </select>
          </label>
        </div>
        <small className="feld-hilfe">{t('lieferung.fensterVorschau', { liste: e.zeitfenster.join(', ') || '–' })}</small>
      </fieldset>

      <div className="feld-reihe zweispaltig">
        <label className="feld">
          <span>{t('lieferung.gebuehr')}</span>
          <input inputMode="decimal" value={d.gebuehr} onChange={(ev) => setze('gebuehr', ev.target.value)} />
        </label>
        <label className="feld">
          <span>{t('lieferung.gratisAb')}</span>
          <input inputMode="decimal" value={d.gratisAb} onChange={(ev) => setze('gratisAb', ev.target.value)} />
        </label>
      </div>

      <fieldset className="kreis-gruppe begrenzung">
        <legend>{t('lieferung.begrenzung')}</legend>
        <label className="ankreuzen">
          <input type="checkbox" checked={d.begrenzt} onChange={(ev) => setze('begrenzt', ev.target.checked)} />
          <Haken an={d.begrenzt} />
          <span>{t('lieferung.begrenzen')}</span>
        </label>
        <small className="feld-hilfe">{d.begrenzt ? t('lieferung.begrenztHilfe') : t('lieferung.unbegrenztHilfe')}</small>
        {d.begrenzt && (
          <>
            <label className="feld halb">
              <span>{t('lieferung.kapazitaet')}</span>
              <input type="number" min={1} max={500} step={1} inputMode="numeric" value={d.kapazitaet} onChange={(ev) => setze('kapazitaet', ev.target.value)} />
            </label>
            <label className="ankreuzen">
              <input type="checkbox" checked={d.plaetzeZeigen} onChange={(ev) => setze('plaetzeZeigen', ev.target.checked)} />
              <Haken an={d.plaetzeZeigen} />
              <span>{t('lieferung.plaetzeZeigen')}</span>
            </label>
          </>
        )}
      </fieldset>

      <label className="ankreuzen">
        <input type="checkbox" checked={d.karte} onChange={(ev) => setze('karte', ev.target.checked)} />
        <Haken an={d.karte} />
        <span>{t('lieferung.karte')}</span>
      </label>

      <label className="feld">
        <span>{t('lieferung.plz')}</span>
        <input value={d.plz} onChange={(ev) => setze('plz', ev.target.value)} inputMode="numeric" />
        <small className="feld-hilfe">{t('lieferung.plzHilfe')}</small>
      </label>
      <label className="feld">
        <span>{t('lieferung.strassen')}</span>
        <textarea rows={2} value={d.strassen} onChange={(ev) => setze('strassen', ev.target.value)} />
        <small className="feld-hilfe">{t('lieferung.strassenHilfe')}</small>
      </label>

      <label className="feld">
        <span>{t('lieferung.voraus')}</span>
        <select value={d.vorausTage} onChange={(ev) => setze('vorausTage', Number(ev.target.value))}>
          {Array.from({ length: 14 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{t('lieferung.vorausTage', { count: n })}</option>)}
        </select>
      </label>

      <Schliesszeiten wert={d.geschlossen} setze={(z) => setze('geschlossen', z)} liefertage={d.liefertage} />

      <div className="vorschau">
        <h3>{t('lieferung.vorschau')}</h3>
        {problem ? (
          <p className="fehlermeldung">{t(`lieferung.fehler.${problem}`)}</p>
        ) : vorschau.length === 0 ? (
          <p>{t('lieferung.vorschauKeine')}</p>
        ) : (
          <ul>
            {vorschau.map((tag) => {
              const s = bestellschluss(tag, e)
              return <li key={tag.getTime()}>{t('lieferung.vorschauTag', { tag: datumKurz(tag, loc), schluss: `${datumKurz(s, loc)} ${uhr(s, loc)}` })}</li>
            })}
          </ul>
        )}
      </div>

      {zeigeProblem && problem && <p className="fehlermeldung" role="alert">{t(`lieferung.fehler.${problem}`)}</p>}
      <Fehler code={fehler} />
      {stand === 'gespeichert' && <p className="erfolg" role="status">{t('gespeichert')}</p>}
      <div className="knopf-reihe">
        <button type="submit" className="knopf" disabled={stand === 'laeuft'}>{t('lieferung.speichern')}</button>
      </div>
    </form>
  )
}
