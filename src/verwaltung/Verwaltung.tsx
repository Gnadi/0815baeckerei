import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { AnmeldeFormular } from '../konto/AnmeldeFormular'
import { Fehler } from '../konto/Fehler'
import { Seitenblatt } from '../konto/Seitenblatt'
import { plattformSeite, useKonto } from '../konto/useKonto'
import { adresseVon, plattformUrl } from '../lib/ziel'
import { ladeVerwaltung, speichereStammdaten, type VerwaltungsStand } from '../services/baeckereien'
import { abmelden, fehlerCode } from '../services/konto'
import type { Stammdaten, VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import { GRENZEN } from '../shared/neueBaeckerei'

type Stand = VerwaltungsStand | { art: 'laden' } | { art: 'fehler' }

/** Die Verwaltung einer Bäckerei unter ihrer eigenen Adresse. Wer dazugehört, entscheiden die Regeln. */
export default function Verwaltung({ slug }: { slug: string }) {
  const { t } = useTranslation('verwaltung')
  const { t: tk } = useTranslation('konto')
  const { konto } = useKonto()
  const [stand, setStand] = useState<Stand>({ art: 'laden' })
  const [versuch, setVersuch] = useState(0)

  useEffect(() => {
    if (!konto?.uid) return
    let aktiv = true
    setStand({ art: 'laden' })
    ladeVerwaltung(slug, konto.uid)
      .then((s) => { if (aktiv) setStand(s) })
      .catch((f: unknown) => {
        console.error('Verwaltung konnte nicht geladen werden', f)
        if (aktiv) setStand({ art: 'fehler' })
      })
    return () => { aktiv = false }
  }, [slug, konto?.uid, versuch])

  useEffect(() => { document.title = `${t('titel')} · ${adresseVon(slug)}` }, [slug, t])

  const kopf = konto ? (
    <p className="formular-konto">
      {tk('angemeldetAls', { email: konto.email })} · <button type="button" className="link-knopf" onClick={() => abmelden()}>{tk('abmelden')}</button>
    </p>
  ) : null

  if (konto === undefined) return <Seitenblatt><p className="hand kuli">{tk('laden')}</p></Seitenblatt>
  if (konto === null) {
    return (
      <Seitenblatt>
        <AnmeldeFormular
          titel={tk('anmelden.verwaltungTitel', { name: adresseVon(slug) })}
          text={tk('anmelden.verwaltungText')}
          weiter={plattformSeite('anmelden', plattformUrl(window.location))}
        />
        <p className="feld-hilfe"><Link to="/">{t('zurueck')}</Link></p>
      </Seitenblatt>
    )
  }
  if (!konto.bestaetigt) return <Seitenblatt kopf={kopf}><p className="unterzeile">{t('unbestaetigt')}</p></Seitenblatt>
  if (stand.art === 'laden') return <Seitenblatt kopf={kopf}><p className="hand kuli">{tk('laden')}</p></Seitenblatt>
  if (stand.art !== 'da') {
    return (
      <Seitenblatt kopf={kopf}>
        <div className="formular-inhalt">
          <h1>{t('titel')}</h1>
          <p className="unterzeile">{t(stand.art)}</p>
          {stand.art === 'fehler' && <button type="button" className="knopf" onClick={() => setVersuch((v) => v + 1)}>{t('nochmal')}</button>}
        </div>
      </Seitenblatt>
    )
  }
  return <Uebersicht b={stand.baeckerei} email={konto.email} />
}

function Uebersicht({ b, email }: { b: VerwalteteBaeckerei; email: string }) {
  const { t } = useTranslation('verwaltung')
  const { t: tk } = useTranslation('konto')
  const [name, setName] = useState(b.stammdaten.name)
  return (
    <Seitenblatt
      kopf={
        <p className="formular-konto">
          {tk('angemeldetAls', { email })} · <button type="button" className="link-knopf" onClick={() => abmelden()}>{tk('abmelden')}</button>
        </p>
      }
    >
      <div className="formular-inhalt">
        <p className="schritt">{t('titel')}</p>
        <h1>{name}</h1>
      </div>

      <section className="verwaltung-abschnitt">
        <h2>{t('zettel.titel')}</h2>
        <p>{t('zettel.text')} <strong className="hand kuli">{adresseVon(b.slug)}</strong></p>
        <p className="feld-hilfe">{b.produktAnzahl > 0 ? t('zettel.produkte', { count: b.produktAnzahl }) : t('zettel.leer')}</p>
        <Link className="knopf leise" to="/">{t('zettel.oeffnen')}</Link>
      </section>

      <StammdatenFormular b={b} gespeichert={(s) => setName(s.name)} />

      <section className="verwaltung-abschnitt">
        <h2>{t('bald.titel')}</h2>
        <ul className="haekchen-liste bald-liste">
          <li>{t('bald.sortiment')}</li>
          <li>{t('bald.liefertage')}</li>
          <li>{t('bald.bestellungen')}</li>
        </ul>
      </section>
    </Seitenblatt>
  )
}

function StammdatenFormular({ b, gespeichert }: { b: VerwalteteBaeckerei; gespeichert: (s: Stammdaten) => void }) {
  const { t } = useTranslation('verwaltung')
  const [s, setS] = useState<Stammdaten>(b.stammdaten)
  const [fehler, setFehler] = useState<string | null>(null)
  const [stand, setStand] = useState<'bereit' | 'laeuft' | 'gespeichert'>('bereit')
  const setze = useCallback(<K extends keyof Stammdaten>(k: K, v: Stammdaten[K]) => { setS((alt) => ({ ...alt, [k]: v })); setStand('bereit') }, [])

  const absenden = async (e: FormEvent) => {
    e.preventDefault()
    setFehler(null)
    setStand('laeuft')
    const sauber: Stammdaten = { ...s, name: s.name.trim(), ort: s.ort.trim(), unterschrift: s.unterschrift.trim(), gruss: s.gruss.trim(), ueberUns: s.ueberUns.trim() }
    if (sauber.name.length < GRENZEN.name[0]) { setStand('bereit'); return setFehler('name-ungueltig') }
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
      {stand === 'gespeichert' && <p className="erfolg" role="status">{t('stammdaten.gespeichert')}</p>}
      <div className="knopf-reihe">
        <button type="submit" className="knopf" disabled={stand === 'laeuft'}>{t('stammdaten.speichern')}</button>
      </div>
    </form>
  )
}
