import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Fehler } from '../konto/Fehler'
import { adresseVon } from '../lib/ziel'
import { speichereBenachrichtigung, speichereStammdaten } from '../services/baeckereien'
import { fehlerCode } from '../services/konto'
import type { Stammdaten, VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import type { Benachrichtigung } from '../shared/bestellung'
import { Haken } from '../components/Kreis'
import { GRENZEN } from '../shared/neueBaeckerei'
import { darf } from '../shared/rechte'

interface Props {
  b: VerwalteteBaeckerei
  aendere: (teil: Partial<VerwalteteBaeckerei>) => void
}

export function Uebersicht({ b, aendere }: Props) {
  const { t } = useTranslation('verwaltung')
  const e = b.einstellungen
  const punkte = [
    { ok: b.produktAnzahl > 0, text: t('bereit.sortiment'), zu: '/verwaltung/sortiment' },
    { ok: e.liefertage.length > 0 && e.zeitfenster.length > 0, text: t('bereit.tage'), zu: '/verwaltung/lieferung' },
    { ok: e.liefergebiet.plz.length > 0 || e.liefergebiet.strassen.length > 0, text: t('bereit.gebiet'), zu: '/verwaltung/lieferung' },
  ]
  const alles = punkte.every((p) => p.ok)

  return (
    <>
      <section className="verwaltung-abschnitt erster">
        <h2>{t('zettel.titel')}</h2>
        <p>{t('zettel.text')} <strong className="hand kuli">{adresseVon(b.slug)}</strong></p>
        <p className="feld-hilfe">{b.produktAnzahl > 0 ? t('zettel.produkte', { count: b.produktAnzahl }) : t('zettel.leer')}</p>
        <Link className="knopf leise" to="/">{t('zettel.oeffnen')}</Link>
      </section>

      <section className="verwaltung-abschnitt">
        <h2>{t('bereit.titel')}</h2>
        <ul className="bereit-liste">
          {punkte.map((p) => (
            <li key={p.text} className={p.ok ? 'ok' : 'offen'}>
              {p.ok ? p.text : <Link to={p.zu}>{p.text}</Link>}
            </li>
          ))}
        </ul>
        {alles && <p className="erfolg">{t('bereit.alles')}</p>}
        <p className="feld-hilfe">{t('bereit.hinweis')}</p>
      </section>

      {darf(b.mitgliedschaft, 'stammdaten') && (
        <>
          <BenachrichtigungFormular b={b} gespeichert={(n) => aendere({ benachrichtigung: n })} />
          <StammdatenFormular b={b} gespeichert={(s) => aendere({ stammdaten: s })} />
        </>
      )}
    </>
  )
}

function StammdatenFormular({ b, gespeichert }: { b: VerwalteteBaeckerei; gespeichert: (s: Stammdaten) => void }) {
  const { t } = useTranslation('verwaltung')
  const [s, setS] = useState<Stammdaten>(b.stammdaten)
  const [fehler, setFehler] = useState<string | null>(null)
  const [stand, setStand] = useState<'bereit' | 'laeuft' | 'gespeichert'>('bereit')
  const setze = <K extends keyof Stammdaten>(k: K, v: Stammdaten[K]) => { setS((alt) => ({ ...alt, [k]: v })); setStand('bereit') }

  const absenden = async (e: FormEvent) => {
    e.preventDefault()
    setFehler(null)
    const sauber: Stammdaten = { ...s, name: s.name.trim(), ort: s.ort.trim(), unterschrift: s.unterschrift.trim(), gruss: s.gruss.trim(), ueberUns: s.ueberUns.trim() }
    if (sauber.name.length < GRENZEN.name[0]) return setFehler('name-ungueltig')
    setStand('laeuft')
    try {
      await speichereStammdaten(b.id, sauber)
      setS(sauber)
      gespeichert(sauber)
      setStand('gespeichert')
    } catch (f) {
      setFehler(fehlerCode(f))
      setStand('bereit')
    }
  }

  const zaehler = (feld: keyof typeof GRENZEN, wert: string) => (
    <small className="feld-hilfe zaehler-text">{t('stammdaten.zeichen', { anzahl: wert.length, max: GRENZEN[feld][1] })}</small>
  )

  return (
    <form className="verwaltung-abschnitt" onSubmit={absenden}>
      <h2>{t('stammdaten.titel')}</h2>
      <div className="feld-reihe zweispaltig">
        <label className="feld">
          <span>{t('stammdaten.name')}</span>
          <input required minLength={GRENZEN.name[0]} maxLength={GRENZEN.name[1]} value={s.name} onChange={(e) => setze('name', e.target.value)} />
        </label>
        <label className="feld">
          <span>{t('stammdaten.ort')}</span>
          <input maxLength={GRENZEN.ort[1]} value={s.ort} onChange={(e) => setze('ort', e.target.value)} />
        </label>
      </div>
      <label className="feld">
        <span>{t('stammdaten.gruss')}</span>
        <textarea rows={3} maxLength={GRENZEN.gruss[1]} value={s.gruss} onChange={(e) => setze('gruss', e.target.value)} placeholder={t('stammdaten.grussHilfe')} />
        {zaehler('gruss', s.gruss)}
      </label>
      <div className="feld-reihe zweispaltig">
        <label className="feld">
          <span>{t('stammdaten.unterschrift')}</span>
          <input maxLength={GRENZEN.unterschrift[1]} value={s.unterschrift} onChange={(e) => setze('unterschrift', e.target.value)} placeholder={t('stammdaten.unterschriftHilfe')} />
        </label>
        <label className="feld">
          <span>{t('stammdaten.sprache')}</span>
          <select value={s.sprache} onChange={(e) => setze('sprache', e.target.value === 'en' ? 'en' : 'de')}>
            <option value="de">Deutsch</option>
            <option value="en">English</option>
          </select>
        </label>
      </div>
      <label className="feld">
        <span>{t('stammdaten.ueberUns')}</span>
        <textarea rows={5} maxLength={GRENZEN.ueberUns[1]} value={s.ueberUns} onChange={(e) => setze('ueberUns', e.target.value)} />
        {zaehler('ueberUns', s.ueberUns)}
      </label>
      <Fehler code={fehler} />
      {stand === 'gespeichert' && <p className="erfolg" role="status">{t('gespeichert')}</p>}
      <div className="knopf-reihe">
        <button type="submit" className="knopf" disabled={stand === 'laeuft'}>{t('stammdaten.speichern')}</button>
      </div>
    </form>
  )
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function BenachrichtigungFormular({ b, gespeichert }: { b: VerwalteteBaeckerei; gespeichert: (n: Benachrichtigung) => void }) {
  const { t } = useTranslation('verwaltung')
  const [n, setN] = useState<Benachrichtigung>(b.benachrichtigung)
  const [fehler, setFehler] = useState<string | null>(null)
  const [stand, setStand] = useState<'bereit' | 'laeuft' | 'gespeichert'>('bereit')

  const absenden = async (e: FormEvent) => {
    e.preventDefault()
    setFehler(null)
    const email = n.email.trim()
    if ((email || n.bestellungen) && !EMAIL.test(email)) return setFehler('ungueltig')
    setStand('laeuft')
    try {
      await speichereBenachrichtigung(b.id, { ...n, email })
      gespeichert({ ...n, email })
      setStand('gespeichert')
    } catch (f) {
      setFehler(fehlerCode(f))
      setStand('bereit')
    }
  }

  return (
    <form className="verwaltung-abschnitt" onSubmit={absenden}>
      <h2>{t('benachrichtigung.titel')}</h2>
      <label className="ankreuzen">
        <input type="checkbox" checked={n.bestellungen} onChange={(e) => { setN({ ...n, bestellungen: e.target.checked }); setStand('bereit') }} />
        <Haken an={n.bestellungen} />
        <span>{t('benachrichtigung.bestellungen')}</span>
      </label>
      <label className="feld">
        <span>{t('benachrichtigung.email')}</span>
        <input type="email" maxLength={120} value={n.email} onChange={(e) => { setN({ ...n, email: e.target.value }); setStand('bereit') }} />
      </label>
      {fehler === 'ungueltig' ? <p className="fehlermeldung" role="alert">{t('benachrichtigung.ungueltig')}</p> : <Fehler code={fehler} />}
      {stand === 'gespeichert' && <p className="erfolg" role="status">{t('gespeichert')}</p>}
      <div className="knopf-reihe">
        <button type="submit" className="knopf" disabled={stand === 'laeuft'}>{t('benachrichtigung.speichern')}</button>
      </div>
    </form>
  )
}
