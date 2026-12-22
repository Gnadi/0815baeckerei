import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocale } from '../i18n/useLocale'
import { Fehler } from '../components/Fehler'
import { aboVerwalten, ladeAbos, type VerwaltetesAbo } from '../services/abos'
import type { AboAktion } from '../shared/abo'
import { fehlerCode } from '../services/fehlergrund'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import { datumKurz, wochentag } from '../shared/format'
import { ausSchluessel, tagSchluessel, wandzeit } from '../shared/zeit'

const WOCHE = [1, 2, 3, 4, 5, 6, 0]
const tagMit = (w: number) => new Date(2026, 10, 1 + w)

/** Summe pro Gebäck über die laufenden (nicht pausierten) Abos eines Wochentags. */
export function aboSummen(abos: VerwaltetesAbo[]): { name: string; menge: number }[] {
  const summe = new Map<string, { name: string; menge: number }>()
  for (const a of abos) {
    if (a.status !== 'aktiv') continue
    for (const p of a.positionen) summe.set(p.id, { name: p.name, menge: (summe.get(p.id)?.menge ?? 0) + p.menge })
  }
  return [...summe.values()]
}

/**
 * Pausieren, fortsetzen und kündigen – für Kundschaft, die anruft. Wer eine E-Mail hat, kann
 * das auch selbst über den Link und bekommt Bescheid, wenn die Bäckerei etwas ändert.
 */
function AboAktionen({ a, fertig }: { a: VerwaltetesAbo; fertig: (fehler: string | null, aktion?: AboAktion) => void }) {
  const { t } = useTranslation('verwaltung')
  const heute = tagSchluessel(wandzeit(new Date()))
  const [bis, setBis] = useState('')
  const [laeuft, setLaeuft] = useState(false)

  const los = async (aktion: AboAktion) => {
    if (aktion.art === 'kuendigen' && !window.confirm(t('abos.kuendigenFrage', { name: a.name }))) return
    setLaeuft(true)
    try {
      await aboVerwalten(a.id, aktion)
      fertig(null, aktion)
    } catch (f) {
      fertig(fehlerCode(f))
    } finally {
      setLaeuft(false)
    }
  }

  return (
    <div className="knopf-reihe abo-aktionen">
      {a.status === 'aktiv' ? (
        <>
          <label className="feld klein">
            <span>{t('abos.pausierenBis')}</span>
            <input type="date" min={heute} value={bis} onChange={(ev) => setBis(ev.target.value)} />
          </label>
          <button type="button" className="knopf klein leise" disabled={laeuft || !bis || bis < heute} onClick={() => los({ art: 'pausieren', bis })}>
            {t('abos.pausieren')}
          </button>
        </>
      ) : (
        <button type="button" className="knopf klein leise" disabled={laeuft} onClick={() => los({ art: 'fortsetzen' })}>{t('abos.fortsetzen')}</button>
      )}
      <button type="button" className="link-knopf gefahr" disabled={laeuft} onClick={() => los({ art: 'kuendigen' })}>{t('abos.kuendigen')}</button>
    </div>
  )
}

/**
 * Die Abos der Bäckerei zum Planen und Verwalten. Eine einzelne Bestellung aus einem Abo
 * storniert die Bäckerei wie jede andere unter „Bestellungen“.
 */
export function Abos({ b }: { b: VerwalteteBaeckerei }) {
  const { t } = useTranslation('verwaltung')
  const loc = useLocale()
  const [abos, setAbos] = useState<VerwaltetesAbo[] | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)

  useEffect(() => {
    let aktiv = true
    ladeAbos(b.id)
      .then((a) => { if (aktiv) setAbos(a) })
      .catch((f: unknown) => { if (aktiv) { setFehler(fehlerCode(f)); setAbos([]) } })
    return () => { aktiv = false }
  }, [b.id])
  // Nach einer Aktion nur das eine Abo hier nachziehen, statt alle neu zu laden: Was der Server daraus macht,
  // ist bekannt (functions/src/abo.ts), und jeder Neuladevorgang kostet einen Lesezugriff je Abo.
  const nachAktion = (id: string) => (f: string | null, aktion?: AboAktion) => {
    setFehler(f)
    if (f || !aktion) return
    setAbos((alle) => (alle ?? []).flatMap((a): VerwaltetesAbo[] => {
      if (a.id !== id) return [a]
      if (aktion.art === 'kuendigen') return []
      return [aktion.art === 'pausieren' ? { ...a, status: 'pausiert', pausiertBis: aktion.bis } : { ...a, status: 'aktiv', pausiertBis: null }]
    }))
  }

  if (!abos) return <section className="verwaltung-abschnitt erster"><h2>{t('abos.titel')}</h2><p className="hand kuli">…</p></section>

  const laufend = abos.filter((a) => a.status === 'aktiv').length
  const heute = tagSchluessel(wandzeit(new Date()))
  return (
    <section className="verwaltung-abschnitt erster">
      <h2>{t('abos.titel')}</h2>
      <p className="bestellungen-summe">{t('abos.summe', { count: laufend, pausiert: abos.length - laufend })}</p>
      <p className="feld-hilfe">{t('abos.hinweis')}</p>
      <Fehler code={fehler} />
      {abos.length === 0 && <p className="feld-hilfe">{t('abos.leer')}</p>}
      {WOCHE.filter((w) => abos.some((a) => a.wochentag === w)).map((w) => {
        const tag = abos.filter((a) => a.wochentag === w).sort((x, y) => x.zeit.localeCompare(y.zeit))
        const summen = aboSummen(tag)
        return (
          <section key={w} className="abo-tag">
            <h3>{wochentag(tagMit(w), loc)}</h3>
            {summen.length > 0 && <p className="feld-hilfe">{summen.map((s) => `${s.menge}× ${s.name}`).join(', ')}</p>}
            <ol className="bestell-liste">
              {tag.map((a) => (
                <li key={a.id} className={`bestell-karte ${a.status === 'aktiv' ? '' : 'status-storniert'}`}>
                  <div className="bestell-kopf">
                    <strong>{a.zeit}</strong> · {a.name}
                    {!a.email && <span className="abzeichen">{t('abos.ohneEmail')}</span>}
                    {a.letzterAusfall && a.letzterAusfall >= heute && (
                      <span className="abzeichen">{t('abos.ausgefallen', { tag: datumKurz(ausSchluessel(a.letzterAusfall)!, loc) })}</span>
                    )}
                    {a.status === 'pausiert' && (
                      <span className="abzeichen">
                        {a.pausiertBis ? t('abos.pausiertBis', { bis: datumKurz(ausSchluessel(a.pausiertBis)!, loc) }) : t('abos.pausiert')}
                      </span>
                    )}
                  </div>
                  <p>{a.adresse.strasse} {a.adresse.hausnummer}{a.adresse.stock && `/${a.adresse.stock}`}, {a.adresse.plz}{a.telefon && ` · ${a.telefon}`}</p>
                  <p>{a.positionen.map((p) => `${p.menge}× ${p.name}`).join(', ')}</p>
                  <AboAktionen a={a} fertig={nachAktion(a.id)} />
                </li>
              ))}
            </ol>
          </section>
        )
      })}
    </section>
  )
}
