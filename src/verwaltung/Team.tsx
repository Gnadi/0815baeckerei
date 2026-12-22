import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Haken } from '../components/Kreis'
import { useLocale } from '../i18n/useLocale'
import { Fehler } from '../components/Fehler'
import { fehlerCode } from '../services/fehlergrund'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import {
  einladen, einladungZurueckziehen, ladeEinladungen, ladeTeam, mitgliedAendern, mitgliedEntfernen,
  type OffeneEinladung, type Teammitglied,
} from '../services/team'
import { datumKurz } from '../shared/format'
import { RECHTE, STANDARD_RECHTE, type Recht, type Rolle } from '../shared/rechte'

/** Rolle und – bei Mitarbeit – die angehakten Bereiche. */
function RollenWahl({ rolle, rechte, aendere, name }: { rolle: Rolle; rechte: Recht[]; aendere: (r: Rolle, rechte: Recht[]) => void; name: string }) {
  const { t } = useTranslation('verwaltung')
  return (
    <div className="rollen-wahl">
      <label className="feld">
        <span>{t('team.rolle')}</span>
        <select value={rolle} onChange={(e) => aendere(e.target.value === 'inhaber' ? 'inhaber' : 'mitarbeit', rechte)}>
          <option value="mitarbeit">{t('rolle.mitarbeit')}</option>
          <option value="inhaber">{t('rolle.inhaber')}</option>
        </select>
      </label>
      {rolle === 'mitarbeit' ? (
        <fieldset className="kreis-gruppe">
          <legend>{t('team.darf')}</legend>
          <div className="rechte-auswahl">
            {RECHTE.map((r) => (
              <label key={r} className="ankreuzen">
                <input type="checkbox" name={`${name}-${r}`} checked={rechte.includes(r)} onChange={(e) => aendere(rolle, e.target.checked ? [...rechte, r] : rechte.filter((x) => x !== r))} />
                <Haken an={rechte.includes(r)} />
                <span>{t(`recht.${r}`)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : <p className="feld-hilfe">{t('team.inhaberDarf')}</p>}
    </div>
  )
}

/** Das Team: Mitglieder mit Rolle und Rechten, Einladungen. Nur für Inhaber:innen sichtbar. */
export function Team({ b, uid }: { b: VerwalteteBaeckerei; uid: string }) {
  const { t } = useTranslation('verwaltung')
  const loc = useLocale()
  const [team, setTeam] = useState<Teammitglied[] | null>(null)
  const [offen, setOffen] = useState<OffeneEinladung[]>([])
  const [fehler, setFehler] = useState<string | null>(null)
  const [meldung, setMeldung] = useState<string | null>(null)

  const laden = async () => {
    try {
      const [m, e] = await Promise.all([ladeTeam(b.id), ladeEinladungen(b.id)])
      setTeam(m)
      setOffen(e)
    } catch (f) { setFehler(fehlerCode(f)); setTeam([]) }
  }
  // laden hängt nur an der Bäckerei.
  useEffect(() => { laden() }, [b.id])

  const aktion = async (f: () => Promise<unknown>, erfolg: string) => {
    setFehler(null)
    setMeldung(null)
    try { await f(); await laden(); setMeldung(erfolg) } catch (x) { setFehler(fehlerCode(x)) }
  }

  if (!team) return <section className="verwaltung-abschnitt erster"><h2>{t('team.titel')}</h2><p className="hand kuli">…</p></section>

  return (
    <>
      <section className="verwaltung-abschnitt erster">
        <h2>{t('team.titel')}</h2>
        <p className="feld-hilfe">{t('team.hilfe')}</p>
        {fehler && (t(`team.fehler.${fehler}`, { defaultValue: '' })
          ? <p className="fehlermeldung" role="alert">{t(`team.fehler.${fehler}`)}</p>
          : <Fehler code={fehler} />)}
        {meldung && <p className="erfolg" role="status">{meldung}</p>}
        <ol className="bestell-liste">
          {team.map((m) => (
            <Mitglied key={m.uid} m={m} selbst={m.uid === uid}
              speichern={(rolle, rechte) => aktion(() => mitgliedAendern({ baeckereiId: b.id, uid: m.uid, rolle, rechte }), t('team.gespeichert'))}
              entfernen={() => { if (window.confirm(t('team.entfernenFrage', { email: m.email }))) aktion(() => mitgliedEntfernen({ baeckereiId: b.id, uid: m.uid }), t('team.entfernt')) }}
            />
          ))}
        </ol>
      </section>
      <Einladen b={b} fertig={(email) => aktion(async () => {}, t('team.eingeladen', { email }))} fehler={setFehler} />
      {offen.length > 0 && (
        <section className="verwaltung-abschnitt">
          <h2>{t('team.offen')}</h2>
          <ul className="bestell-liste">
            {offen.map((e) => (
              <li key={e.id} className="bestell-karte">
                <div className="bestell-kopf">
                  <strong>{e.email}</strong> · {t(`rolle.${e.rolle}`)}
                  <span className="bestell-nr">{t('team.bis', { datum: datumKurz(e.ablauf, loc) })}</span>
                </div>
                <div className="knopf-reihe">
                  <button type="button" className="link-knopf gefahr" onClick={() => aktion(() => einladungZurueckziehen({ baeckereiId: b.id, id: e.id }), t('team.zurueckgezogen'))}>
                    {t('team.zurueckziehen')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

function Mitglied({ m, selbst, speichern, entfernen }: { m: Teammitglied; selbst: boolean; speichern: (r: Rolle, rechte: Recht[]) => void; entfernen: () => void }) {
  const { t } = useTranslation('verwaltung')
  const [rolle, setRolle] = useState(m.rolle)
  const [rechte, setRechte] = useState(m.rechte)
  const geaendert = rolle !== m.rolle || rechte.slice().sort().join() !== m.rechte.slice().sort().join()
  return (
    <li className="bestell-karte">
      <div className="bestell-kopf">
        <strong>{m.email || t('team.ohneEmail')}</strong>{selbst && ` · ${t('team.du')}`}
      </div>
      <RollenWahl rolle={rolle} rechte={rechte} name={m.uid} aendere={(r, re) => { setRolle(r); setRechte(re) }} />
      <div className="knopf-reihe">
        <button type="button" className="knopf klein" disabled={!geaendert} onClick={() => speichern(rolle, rechte)}>{t('stammdaten.speichern')}</button>
        <button type="button" className="link-knopf gefahr" onClick={entfernen}>{selbst ? t('team.verlassen') : t('team.entfernen')}</button>
      </div>
    </li>
  )
}

function Einladen({ b, fertig, fehler }: { b: VerwalteteBaeckerei; fertig: (email: string) => void; fehler: (f: string | null) => void }) {
  const { t } = useTranslation('verwaltung')
  const [email, setEmail] = useState('')
  const [rolle, setRolle] = useState<Rolle>('mitarbeit')
  const [rechte, setRechte] = useState<Recht[]>(STANDARD_RECHTE)
  const [laeuft, setLaeuft] = useState(false)

  const absenden = async (e: FormEvent) => {
    e.preventDefault()
    fehler(null)
    setLaeuft(true)
    try {
      await einladen({ baeckereiId: b.id, email: email.trim(), rolle, rechte })
      fertig(email.trim())
      setEmail('')
    } catch (f) {
      fehler(fehlerCode(f))
    } finally {
      setLaeuft(false)
    }
  }

  return (
    <form className="verwaltung-abschnitt" onSubmit={absenden}>
      <h2>{t('team.einladen')}</h2>
      <label className="feld">
        <span>{t('team.email')}</span>
        <input type="email" required maxLength={120} value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <RollenWahl rolle={rolle} rechte={rechte} name="neu" aendere={(r, re) => { setRolle(r); setRechte(re) }} />
      <p className="feld-hilfe">{t('team.einladenHilfe')}</p>
      <div className="knopf-reihe">
        <button type="submit" className="knopf" disabled={laeuft}>{t('team.einladenKnopf')}</button>
      </div>
    </form>
  )
}
