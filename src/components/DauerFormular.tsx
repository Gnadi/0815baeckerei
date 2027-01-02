import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocale } from '../i18n/useLocale'
import { fehlerCode } from '../services/fehlergrund'
import { hatPlan, planZeilen, WOCHE, type Dauer, type DauerPlan } from '../shared/dauer'
import { MAX_MENGE_FIRMA, type FirmenOrt } from '../shared/firma'
import { datumKurz, wochentag, wochentagKurz } from '../shared/format'
import { tageKurz } from '../shared/liefertage'
import type { Warenkorb, Wochentag } from '../shared/typen'
import { ausSchluessel, tagSchluessel } from '../shared/zeit'

// Der Wochenplan einer Firma: einmal auf ihrem Bestellblatt (/b2b), einmal im Reiter „Firmen“ der Verwaltung, wenn
// jemand anruft. Beide Seiten laden dafür die Texte aus `firma`.

type Ort = Pick<FirmenOrt, 'id' | 'name' | 'strasse' | 'hausnummer'>
const tagMit = (w: number) => new Date(2026, 10, 1 + w)
const ortText = (o: Ort) => o.name || `${o.strasse} ${o.hausnummer}`

/** Der Plan zum Lesen: „Mo–Fr: 120× Semmel“, je Ort; dazu eine laufende oder kommende Pause. */
export function DauerPlanListe({ dauer, orte }: { dauer: Dauer; orte: Ort[] }) {
  const { t } = useTranslation('firma')
  const loc = useLocale()
  const mitPlan = orte.filter((o) => dauer.plan[o.id])
  return (
    <>
      <ul className="dauer-plan">
        {mitPlan.map((o) => (
          <li key={o.id}>
            {orte.length > 1 && <strong>{ortText(o)}</strong>}
            {planZeilen(dauer.plan[o.id]).map((z) => (
              <div key={z.tage.join()}>{tageKurz(z.tage, (w) => wochentagKurz(tagMit(w), loc))}: {Object.entries(z.korb).map(([pid, n]) => `${n}× ${dauer.namen[pid] ?? pid}`).join(', ')}</div>
            ))}
          </li>
        ))}
      </ul>
      {dauer.pause && dauer.pause.bis >= tagSchluessel(new Date()) && (
        <p className="feld-hilfe">{t('dauer.pauseVonBis', { von: datumKurz(ausSchluessel(dauer.pause.von)!, loc), bis: datumKurz(ausSchluessel(dauer.pause.bis)!, loc) })}</p>
      )}
    </>
  )
}

/** Mengen je Gebäck und Wochentag für einen Ort nach dem anderen, dazu eine Pause. */
export function DauerFormular({ orte, liefertage, produkte, dauer, speichern, abbrechen }: {
  orte: Ort[]; liefertage: Wochentag[]; produkte: { id: string; name: string; hoechstens: number | null; weg?: boolean }[]; dauer: Dauer
  speichern: (plan: DauerPlan, pause: Dauer['pause']) => Promise<void>; abbrechen: () => void
}) {
  const { t } = useTranslation('firma')
  const loc = useLocale()
  const tage = WOCHE.filter((w) => liefertage.includes(w))
  const [plan, setPlan] = useState<DauerPlan>(dauer.plan)
  const heute = tagSchluessel(new Date())
  // Eine vergangene Pause ist erledigt: Sie soll nicht als Vorschlag stehen bleiben.
  const alte = dauer.pause && dauer.pause.bis >= heute ? dauer.pause : null
  const [pause, setPause] = useState({ von: alte?.von ?? '', bis: alte?.bis ?? '' })
  const [ortId, setOrtId] = useState(orte[0]?.id ?? '')
  const [fehler, setFehler] = useState<{ grund: string; produkte: string[] } | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const ort = orte.find((o) => o.id === ortId) ?? orte[0]
  if (!ort) return null

  const koerbe = plan[ort.id] ?? {}
  const setzeTage = (neu: DauerPlan[string]) => setPlan((p) => {
    const { [ort.id]: _alt, ...rest } = p
    const voll = Object.fromEntries(Object.entries(neu).filter(([, korb]) => korb && Object.keys(korb).length)) as DauerPlan[string]
    return Object.keys(voll).length ? { ...rest, [ort.id]: voll } : rest
  })
  const setze = (w: Wochentag, pid: string, n: number) => {
    const { [pid]: _alt, ...rest } = koerbe[w] ?? {}
    setzeTage({ ...koerbe, [w]: n > 0 ? { ...rest, [pid]: n } : rest })
  }
  const vorlage = tage.find((w) => koerbe[w])
  const stueck = (korb: Warenkorb | undefined) => Object.values(korb ?? {}).reduce((s, n) => s + n, 0)

  const absenden = async (ev: FormEvent) => {
    ev.preventDefault()
    // Was nirgends mehr eine Zeile hat (Ort oder Wochentag weggefallen), geht nicht mit: Der Server lehnte es ab.
    const sauber: DauerPlan = Object.fromEntries(orte.filter((o) => plan[o.id]).map((o) => [o.id, Object.fromEntries(tage.filter((w) => plan[o.id][w]).map((w) => [w, plan[o.id][w]]))]))
    if (!hatPlan(sauber) && hatPlan(dauer.plan) && !window.confirm(t('dauer.beendenFrage'))) return
    if (!hatPlan(sauber) && !hatPlan(dauer.plan)) { setFehler({ grund: 'korb-leer', produkte: [] }); return }
    if (!!pause.von !== !!pause.bis) { setFehler({ grund: 'pause-ungueltig', produkte: [] }); return }
    setFehler(null)
    setLaeuft(true)
    try {
      await speichern(sauber, pause.von ? pause : null)
    } catch (f) {
      const roh = (f as { details?: { produkte?: unknown } })?.details?.produkte
      setFehler({ grund: fehlerCode(f), produkte: Array.isArray(roh) ? roh.map((p) => produkte.find((z) => z.id === p)?.name ?? '').filter(Boolean) : [] })
      setLaeuft(false)
    }
  }

  return (
    <form className="eintragen dauer-formular" onSubmit={absenden}>
      <h3>{t('dauer.formular')}</h3>
      <p className="feld-hilfe">{t('dauer.hilfe')}</p>
      {orte.length > 1 && (
        <div className="chips" role="group" aria-label={t('ort')}>
          {orte.map((o) => (
            <button key={o.id} type="button" className={o.id === ort.id ? 'aktiv' : ''} aria-pressed={o.id === ort.id} onClick={() => setOrtId(o.id)}>
              {ortText(o)}{plan[o.id] && <> ✓<span className="nur-vorlesen"> {t('dauer.eingetragen')}</span></>}
            </button>
          ))}
        </div>
      )}
      <div className="dauer-rahmen">
        <table className="dauer-tabelle">
          <thead>
            <tr>
              <th scope="col"><span className="nur-vorlesen">{t('dauer.gebaeck')}</span></th>
              {tage.map((w) => <th key={w} scope="col"><abbr title={wochentag(tagMit(w), loc)}>{wochentagKurz(tagMit(w), loc)}</abbr></th>)}
            </tr>
          </thead>
          <tbody>
            {produkte.map((p) => (
              <tr key={p.id}>
                <th scope="row">{p.name}{(p.weg || p.hoechstens !== null) && <small className="feld-hilfe">{p.weg ? t('dauer.weg') : t('dauer.hoechstens', { n: p.hoechstens })}</small>}</th>
                {tage.map((w) => (
                  <td key={w}>
                    <input
                      type="number" min={0} max={p.hoechstens ?? MAX_MENGE_FIRMA} step={1} inputMode="numeric" placeholder="–" value={koerbe[w]?.[p.id] ?? ''}
                      aria-label={t('dauer.menge', { produkt: p.name, tag: wochentag(tagMit(w), loc) })}
                      onChange={(ev) => setze(w, p.id, Math.floor(Number(ev.target.value)) || 0)}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot><tr><th scope="row">{t('dauer.stueck')}</th>{tage.map((w) => <td key={w}>{stueck(koerbe[w]) || ''}</td>)}</tr></tfoot>
        </table>
      </div>
      {vorlage !== undefined && tage.length > 1 && (
        <p><button type="button" className="knopf klein leise" onClick={() => setzeTage(Object.fromEntries(tage.map((w) => [w, koerbe[vorlage]])) as DauerPlan[string])}>
          {t('dauer.aufAlle', { tag: wochentag(tagMit(vorlage), loc) })}
        </button></p>
      )}
      <fieldset className="firmen-ort">
        <legend>{t('dauer.pause')}</legend>
        <p className="feld-hilfe">{t('dauer.pauseHilfe')}</p>
        <div className="feld-reihe zweispaltig">
          <label className="feld"><span>{t('dauer.von')}</span><input type="date" min={alte && alte.von < heute ? alte.von : heute} value={pause.von} onChange={(e) => setPause((p) => ({ ...p, von: e.target.value }))} /></label>
          <label className="feld"><span>{t('dauer.bis')}</span><input type="date" min={pause.von || heute} value={pause.bis} onChange={(e) => setPause((p) => ({ ...p, bis: e.target.value }))} /></label>
        </div>
      </fieldset>
      {fehler && (
        <p className="fehlermeldung" role="alert">
          {t([`dauer.fehler.${fehler.grund}`, `fehler.${fehler.grund}`, 'fehler.unbekannt'])}{fehler.produkte.length > 0 && ` (${fehler.produkte.join(', ')})`}
        </p>
      )}
      <div className="knopf-reihe">
        <button type="submit" className="knopf" disabled={laeuft}>{t('dauer.speichern')}</button>
        <button type="button" className="link-knopf" disabled={laeuft} onClick={abbrechen}>{t('dauer.abbrechen')}</button>
      </div>
    </form>
  )
}
