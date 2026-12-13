import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Fehler } from '../konto/Fehler'
import { adresseVon, baeckereiUrl, HAUPTDOMAIN } from '../lib/ziel'
import { adresseFuer, aendereAdresse, speichereBenachrichtigung, speichereKontakt, speichereStammdaten } from '../services/baeckereien'
import { mitgliedEntfernen } from '../services/team'
import { fehlerCode } from '../services/konto'
import type { Stammdaten, VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import type { Benachrichtigung } from '../shared/bestellung'
import { Haken } from '../components/Kreis'
import { GRENZEN, GRENZEN_KONTAKT, kontaktVollstaendig, pruefeKontakt, type Kontakt } from '../shared/neueBaeckerei'
import { darf } from '../shared/rechte'
import { AufEinenBlick } from './AufEinenBlick'
import { ADRESS_WECHSEL } from '../shared/adresse'
import { istReserviert, istSlug } from '../shared/subdomain'

interface Props {
  b: VerwalteteBaeckerei
  uid: string
  aendere: (teil: Partial<VerwalteteBaeckerei>) => void
}

export function Uebersicht({ b, aendere, uid }: Props) {
  const { t } = useTranslation('verwaltung')
  const e = b.einstellungen
  const punkte = [
    { ok: b.produktAnzahl > 0, text: t('bereit.sortiment'), zu: '/verwaltung/sortiment' },
    { ok: e.liefertage.length > 0 && e.zeitfenster.length > 0, text: t('bereit.tage'), zu: '/verwaltung/lieferung' },
    { ok: e.liefergebiet.plz.length > 0 || e.liefergebiet.strassen.length > 0, text: t('bereit.gebiet'), zu: '/verwaltung/lieferung' },
    { ok: kontaktVollstaendig(b.kontakt), text: t('bereit.impressum'), zu: '/verwaltung#kontakt' },
  ]
  const alles = punkte.every((p) => p.ok)

  // Mit dem Recht „Bestellungen“ steht oben, was ansteht und wie es läuft; sonst der Zettel.
  const blick = darf(b.mitgliedschaft, 'bestellungen')
  return (
    <>
      {blick && <AufEinenBlick b={b} />}
      <section className={`verwaltung-abschnitt ${blick ? '' : 'erster'}`}>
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
        {/* Pflichten, die Semmelpost nicht abnehmen kann: Belege stellt die Kasse der Bäckerei aus, die Allergene
            hängen an ihrem Rezept. Deshalb stehen sie dort, wo sie vor der ersten Bestellung hinschaut. */}
        <div className="pflichten">
          <h3>{t('bereit.pflichten.titel')}</h3>
          <p><strong>{t('bereit.pflichten.belegTitel')}</strong> {t('bereit.pflichten.beleg')}</p>
          <p><strong>{t('bereit.pflichten.allergeneTitel')}</strong> {t('bereit.pflichten.allergene')}</p>
        </div>
      </section>

      {b.mitgliedschaft.rolle === 'mitarbeit' && <Verlassen b={b} uid={uid} />}
      {darf(b.mitgliedschaft, 'stammdaten') && (
        <>
          <BenachrichtigungFormular b={b} gespeichert={(n) => aendere({ benachrichtigung: n })} />
          <StammdatenFormular b={b} gespeichert={(s) => aendere({ stammdaten: s })} />
          <KontaktFormular b={b} gespeichert={(k) => aendere({ kontakt: k })} />
        </>
      )}
      {darf(b.mitgliedschaft, 'adresse') && <AdresseFormular b={b} />}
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

const KONTAKT_FELDER: { feld: keyof Kontakt; breit?: boolean; typ?: string; auto?: string }[] = [
  { feld: 'firma', breit: true, auto: 'organization' },
  { feld: 'strasse', breit: true, auto: 'street-address' },
  { feld: 'plz', auto: 'postal-code' },
  { feld: 'ort', auto: 'address-level2' },
  { feld: 'telefon', typ: 'tel', auto: 'tel' },
  { feld: 'email', typ: 'email', auto: 'email' },
  { feld: 'uid' },
  { feld: 'firmenbuch' },
]

/** Kontakt und Impressum (ECG § 5): öffentlich auf /impressum und in E-Mails an die Kundschaft. */
function KontaktFormular({ b, gespeichert }: { b: VerwalteteBaeckerei; gespeichert: (k: Kontakt) => void }) {
  const { t } = useTranslation('verwaltung')
  const [k, setK] = useState<Kontakt>(b.kontakt)
  const [fehler, setFehler] = useState<string | null>(null)
  const [stand, setStand] = useState<'bereit' | 'laeuft' | 'gespeichert'>('bereit')
  const setze = (feld: keyof Kontakt, wert: string) => { setK((alt) => ({ ...alt, [feld]: wert })); setStand('bereit') }

  const absenden = async (e: FormEvent) => {
    e.preventDefault()
    setFehler(null)
    const sauber = Object.fromEntries(Object.entries(k).map(([f, v]) => [f, v.trim()])) as Kontakt
    const feld = pruefeKontakt(sauber)
    if (feld) return setFehler(feld)
    setStand('laeuft')
    try {
      await speichereKontakt(b.id, sauber)
      setK(sauber)
      gespeichert(sauber)
      setStand('gespeichert')
    } catch (f) {
      setFehler(fehlerCode(f))
      setStand('bereit')
    }
  }

  return (
    <form id="kontakt" className="verwaltung-abschnitt" onSubmit={absenden}>
      <h2>{t('kontakt.titel')}</h2>
      <p className="feld-hilfe">{t('kontakt.hilfe')}</p>
      <div className="kontakt-raster">
        {KONTAKT_FELDER.map(({ feld, breit, typ, auto }) => (
          <label key={feld} className={`feld ${breit ? 'ganz' : ''}`}>
            <span>{t(`kontakt.${feld}`)}</span>
            <input type={typ ?? 'text'} autoComplete={auto ?? 'off'} maxLength={GRENZEN_KONTAKT[feld]} value={k[feld]} onChange={(e) => setze(feld, e.target.value)} />
          </label>
        ))}
        <label className="feld ganz">
          <span>{t('kontakt.behoerde')}</span>
          <textarea rows={2} maxLength={GRENZEN_KONTAKT.behoerde} value={k.behoerde} onChange={(e) => setze('behoerde', e.target.value)} placeholder={t('kontakt.behoerdeBeispiel')} />
        </label>
      </div>
      {fehler && (fehler in GRENZEN_KONTAKT
        ? <p className="fehlermeldung" role="alert">{t('kontakt.ungueltig', { feld: t(`kontakt.${fehler}`) })}</p>
        : <Fehler code={fehler} />)}
      {stand === 'gespeichert' && <p className="erfolg" role="status">{t('gespeichert')}</p>}
      <div className="knopf-reihe">
        <button type="submit" className="knopf" disabled={stand === 'laeuft'}>{t('stammdaten.speichern')}</button>
      </div>
    </form>
  )
}

/** Mitarbeit kann die Bäckerei selbst verlassen; danach ist der Zugriff sofort weg. */
function Verlassen({ b, uid }: { b: VerwalteteBaeckerei; uid: string }) {
  const { t } = useTranslation('verwaltung')
  const [fehler, setFehler] = useState<string | null>(null)
  return (
    <section className="verwaltung-abschnitt">
      <h2>{t('team.titel')}</h2>
      <p className="feld-hilfe">{t('team.mitarbeitHinweis')}</p>
      <Fehler code={fehler} />
      <button
        type="button"
        className="link-knopf gefahr"
        onClick={async () => {
          if (!window.confirm(t('team.verlassenFrage', { name: b.stammdaten.name }))) return
          try { await mitgliedEntfernen({ baeckereiId: b.id, uid }); window.location.reload() } catch (f) { setFehler(fehlerCode(f)) }
        }}
      >
        {t('team.verlassen')}
      </button>
    </section>
  )
}

type AdressStand = 'leer' | 'pruefen' | 'frei' | 'eigene' | 'vergeben' | 'ungueltig' | 'reserviert' | 'gleich'

/**
 * Neue Adresse für die Bäckerei (nur Inhaber:innen). Die alte leitet zwölf Monate weiter;
 * danach geht es unter der neuen Adresse weiter – dort einmal neu anmelden, weil die
 * Anmeldung im Browser pro Adresse gilt.
 */
function AdresseFormular({ b }: { b: VerwalteteBaeckerei }) {
  const { t } = useTranslation('verwaltung')
  const { t: tk } = useTranslation('konto')
  const [slug, setSlug] = useState('')
  const [stand, setStand] = useState<AdressStand>('leer')
  const [fehler, setFehler] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const uebrig = Math.max(0, ADRESS_WECHSEL - b.adressWechsel)

  useEffect(() => {
    const s = slug.trim()
    if (!s) return setStand('leer')
    if (s === b.slug) return setStand('gleich')
    if (!istSlug(s)) return setStand('ungueltig')
    if (istReserviert(s)) return setStand('reserviert')
    setStand('pruefen')
    let aktiv = true
    const zeit = setTimeout(() => {
      adresseFuer(s, b.id).then((x) => { if (aktiv) setStand(x) }).catch(() => { if (aktiv) setStand('leer') })
    }, 400)
    return () => { aktiv = false; clearTimeout(zeit) }
  }, [slug, b.slug, b.id])

  const absenden = async (e: FormEvent) => {
    e.preventDefault()
    setFehler(null)
    const neu = slug.trim()
    if (!window.confirm(t('adresse.frage', { alt: adresseVon(b.slug), neu: adresseVon(neu) }))) return
    setLaeuft(true)
    try {
      const vergeben = await aendereAdresse(b.id, neu)
      window.location.assign(baeckereiUrl(vergeben, '/verwaltung', window.location))
    } catch (f) {
      setFehler(fehlerCode(f))
      setLaeuft(false)
    }
  }

  const text: Partial<Record<AdressStand, string>> = {
    pruefen: tk('registrieren.adressePruefen'),
    frei: tk('registrieren.adresseFrei'),
    eigene: t('adresse.eigene'),
    vergeben: tk('registrieren.adresseVergeben'),
    ungueltig: tk('fehler.adresse-ungueltig'),
    reserviert: tk('fehler.adresse-reserviert'),
    gleich: t('adresse.gleich'),
  }

  return (
    <form id="adresse" className="verwaltung-abschnitt" onSubmit={absenden}>
      <h2>{t('adresse.titel')}</h2>
      <p>{t('adresse.jetzt')} <strong className="hand kuli">{adresseVon(b.slug)}</strong></p>
      <p className="feld-hilfe">{t('adresse.hilfe', { count: uebrig })}</p>
      <label className="feld">
        <span>{t('adresse.neu')}</span>
        <span className="feld-suffix">
          <input
            value={slug}
            onChange={(e) => setSlug(e.target.value.toLowerCase())}
            disabled={uebrig === 0}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-describedby="adresse-neu-stand"
          />
          <span>.{HAUPTDOMAIN}</span>
        </span>
        <small id="adresse-neu-stand" className={`feld-hilfe adresse-${stand === 'eigene' ? 'frei' : stand}`} aria-live="polite">{text[stand] ?? ''}</small>
      </label>
      <Fehler code={fehler} />
      <div className="knopf-reihe">
        <button type="submit" className="knopf" disabled={laeuft || uebrig === 0 || (stand !== 'frei' && stand !== 'eigene')}>{t('adresse.aendern')}</button>
      </div>
    </form>
  )
}
