import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { baeckereiUrl, HAUPTDOMAIN, plattformUrl } from '../lib/ziel'
import { adresseFrei, baeckereiAnlegen, eigeneBaeckerei } from '../services/baeckereien'
import { abmelden, bestaetigungSenden, registrieren, setzeMailSprache } from '../services/konto'
import { fehlerCode } from '../services/fehlergrund'
import { pruefeNeueBaeckerei } from '../shared/neueBaeckerei'
import { RECHTSTEXTE_VERSION } from '../shared/recht'
import { Haken } from '../components/Kreis'
import { istReserviert, istSlug, slugAus } from '../shared/subdomain'
import { leseWunsch, vergissWunsch } from '../lib/wunsch'
import { AnmeldeFormular } from './AnmeldeFormular'
import { Fehler } from './Fehler'
import { GoogleKnopf } from './GoogleKnopf'
import { Seitenblatt } from './Seitenblatt'
import { plattformSeite, useKonto } from './useKonto'

// Drei Schritte: Konto anlegen → E-Mail bestätigen → Bäckerei mit Adresse anlegen. Mit Google
// entfällt der zweite, weil Google die Adresse schon bestätigt hat.
// Welcher Schritt dran ist, ergibt sich aus dem Konto – wer die Seite neu lädt oder nach dem
// Bestätigen zurückkommt, landet von selbst beim richtigen.

const weiterUrl = () => plattformSeite('registrieren', plattformUrl(window.location))

export default function Registrieren() {
  const { t } = useTranslation('konto')
  const { konto, bestaetigungPruefen } = useKonto()
  const [eigene, setEigene] = useState<{ slug: string } | null | undefined>(undefined)
  const [neu, setNeu] = useState<string | null>(null)

  useEffect(() => {
    setEigene(undefined)
    if (!konto?.bestaetigt) return
    let aktiv = true
    eigeneBaeckerei(konto.uid).then((e) => { if (aktiv) setEigene(e) }).catch(() => { if (aktiv) setEigene(null) })
    return () => { aktiv = false }
  }, [konto?.uid, konto?.bestaetigt])

  const kopf = konto ? (
    <div className="konto-leiste">
      <span className="konto-mail">{t('angemeldetAls', { email: konto.email })}</span>
      <button type="button" className="knopf klein leise" onClick={() => abmelden()}>{t('abmelden')}</button>
    </div>
  ) : null

  if (konto === undefined || (konto?.bestaetigt && eigene === undefined && !neu)) {
    return <Seitenblatt><p className="hand kuli">{t('laden')}</p></Seitenblatt>
  }
  const fertig = neu ?? eigene?.slug
  if (konto && fertig) return <Seitenblatt kopf={kopf}><Fertig slug={fertig} schonDa={!neu} /></Seitenblatt>
  if (!konto) return <Seitenblatt><KontoSchritt /></Seitenblatt>
  if (!konto.bestaetigt) return <Seitenblatt kopf={kopf}><BestaetigenSchritt email={konto.email} pruefen={bestaetigungPruefen} /></Seitenblatt>
  return <Seitenblatt kopf={kopf}><BaeckereiSchritt fertig={setNeu} /></Seitenblatt>
}

/**
 * Schritt 1: Konto anlegen oder anmelden. Auch für Einladungen ins Team genutzt
 * (`kopf` ersetzt Schritt und Titel, `vorgabeEmail` füllt die eingeladene Adresse vor).
 */
export function KontoSchritt({ kopf, vorgabeEmail = '' }: { kopf?: ReactNode; vorgabeEmail?: string }) {
  const { t, i18n } = useTranslation('konto')
  const [schonKonto, setSchonKonto] = useState(false)
  const [email, setEmail] = useState(vorgabeEmail)
  const [passwort, setPasswort] = useState('')
  const [fehler, setFehler] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)

  if (schonKonto) {
    return (
      <>
        <AnmeldeFormular titel={t('registrieren.anmelden')} weiter={weiterUrl()} emailHinweis={vorgabeEmail || undefined} />
        <p className="nebenlink"><button type="button" className="link-knopf" onClick={() => setSchonKonto(false)}>{t('registrieren.nochKeinKonto')}</button></p>
      </>
    )
  }

  const absenden = async (e: FormEvent) => {
    e.preventDefault()
    setFehler(null)
    if (passwort.length < 8) return setFehler('auth/weak-password')
    setLaeuft(true)
    try {
      setzeMailSprache(i18n.language)
      await registrieren(email, passwort, weiterUrl())
    } catch (f) {
      setFehler(fehlerCode(f))
      setLaeuft(false)
    }
  }

  return (
    <form className="formular-inhalt" onSubmit={absenden}>
      {kopf ?? (
        <>
          <p className="schritt">{t('registrieren.schritt', { nr: 1 })}</p>
          <h1>{t('registrieren.titel')}</h1>
          <p className="unterzeile">{t('registrieren.kontoText')}</p>
          <WunschZeile />
        </>
      )}
      <label className="feld">
        <span>{t('email')}</span>
        <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="feld">
        <span>{t('passwort')}</span>
        <input type="password" required minLength={8} autoComplete="new-password" value={passwort} onChange={(e) => setPasswort(e.target.value)} />
        <small className="feld-hilfe">{t('passwortHilfe')}</small>
      </label>
      <Fehler code={fehler} />
      <div className="aktionen">
        <button type="submit" className="knopf" disabled={laeuft}>{t('registrieren.kontoAnlegen')}</button>
        <button type="button" className="link-knopf" onClick={() => setSchonKonto(true)}>{t('registrieren.schonKonto')}</button>
      </div>
      <GoogleKnopf emailHinweis={vorgabeEmail || undefined} />
    </form>
  )
}

/** Die auf der Startseite geprüfte Adresse, damit man sieht, wofür man sich gerade anmeldet. */
function WunschZeile() {
  const { t } = useTranslation('konto')
  const [wunsch] = useState(leseWunsch)
  if (!wunsch) return null
  return <p className="hand kuli">{t('registrieren.wunsch', { adresse: `${wunsch.slug}.${HAUPTDOMAIN}` })}</p>
}

/** Schritt 2: E-Mail bestätigen; prüft alle paar Sekunden von selbst. Wer mit Google kommt, ist schon bestätigt. */
export function BestaetigenSchritt({ email, pruefen }: { email: string; pruefen: () => Promise<boolean> }) {
  const { t, i18n } = useTranslation('konto')
  const [hinweis, setHinweis] = useState<'nochNicht' | 'gesendet' | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)

  // Wer im anderen Tab bestätigt, soll hier nicht klicken müssen. Nachgefragt wird nur, solange dieser Tab zu
  // sehen ist, und höchstens 15 Minuten am Stück; kommt er wieder nach vorn, gleich einmal und dann weiter.
  // Ein vergessener Tab fragte sonst rund 900-mal in der Stunde bei Firebase Authentication nach.
  useEffect(() => {
    let uhr: ReturnType<typeof setInterval> | undefined
    let start = 0
    const halt = () => { clearInterval(uhr); uhr = undefined }
    const los = () => {
      halt()
      if (document.hidden) return
      start = Date.now()
      pruefen().catch(() => {})
      uhr = setInterval(() => {
        if (document.hidden || Date.now() - start > 15 * 60_000) halt()
        else pruefen().catch(() => {})
      }, 4000)
    }
    los()
    document.addEventListener('visibilitychange', los)
    window.addEventListener('focus', los)
    return () => {
      halt()
      document.removeEventListener('visibilitychange', los)
      window.removeEventListener('focus', los)
    }
  }, [pruefen])

  return (
    <div className="formular-inhalt">
      <p className="schritt">{t('registrieren.schritt', { nr: 2 })}</p>
      <h1>{t('registrieren.bestaetigenTitel')}</h1>
      <p className="unterzeile"><Trans t={t} i18nKey="registrieren.bestaetigenText" values={{ email }} components={{ b: <strong /> }} /></p>
      <WunschZeile />
      {hinweis && <p className={hinweis === 'gesendet' ? 'erfolg' : 'hand kuli'}>{t(`registrieren.${hinweis}`)}</p>}
      <Fehler code={fehler} />
      <div className="aktionen">
        <button type="button" className="knopf" onClick={async () => { setFehler(null); if (!(await pruefen())) setHinweis('nochNicht') }}>
          {t('registrieren.bestaetigt')}
        </button>
        <button
          type="button"
          className="link-knopf"
          onClick={async () => {
            setFehler(null)
            try { setzeMailSprache(i18n.language); await bestaetigungSenden(weiterUrl()); setHinweis('gesendet') } catch (f) { setFehler(fehlerCode(f)) }
          }}
        >
          {t('registrieren.nochmalSenden')}
        </button>
      </div>
    </div>
  )
}

type AdressStand = 'leer' | 'pruefen' | 'frei' | 'vergeben' | 'ungueltig' | 'reserviert'

function BaeckereiSchritt({ fertig }: { fertig: (slug: string) => void }) {
  const { t, i18n } = useTranslation('konto')
  // Was auf der Startseite geprüft wurde, steht schon drin (src/lib/wunsch.ts).
  const [wunsch] = useState(leseWunsch)
  const [name, setName] = useState(wunsch?.name ?? '')
  const [ort, setOrt] = useState('')
  const [slug, setSlug] = useState(wunsch?.slug ?? '')
  const [slugSelbst, setSlugSelbst] = useState(!!wunsch && wunsch.slug !== slugAus(wunsch.name))
  const [sprache, setSprache] = useState<'de' | 'en'>(i18n.language === 'en' ? 'en' : 'de')
  const [adresse, setAdresse] = useState<AdressStand>('leer')
  const [fehler, setFehler] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const [zugestimmt, setZugestimmt] = useState(false)

  const adresseWirklich = slugSelbst ? slug : slugAus(name)

  useEffect(() => {
    const s = adresseWirklich
    if (!s) return setAdresse('leer')
    if (!istSlug(s)) return setAdresse('ungueltig')
    if (istReserviert(s)) return setAdresse('reserviert')
    setAdresse('pruefen')
    let aktiv = true
    const t = setTimeout(() => {
      adresseFrei(s).then((frei) => { if (aktiv) setAdresse(frei ? 'frei' : 'vergeben') }).catch(() => { if (aktiv) setAdresse('leer') })
    }, 400)
    return () => { aktiv = false; clearTimeout(t) }
  }, [adresseWirklich])

  const absenden = async (e: FormEvent) => {
    e.preventDefault()
    setFehler(null)
    const geprueft = pruefeNeueBaeckerei({ name, ort, slug: adresseWirklich, sprache })
    if (!geprueft.ok) return setFehler(geprueft.grund)
    if (!zugestimmt) return setFehler('zustimmung-fehlt')
    setLaeuft(true)
    try {
      const { slug: vergeben } = await baeckereiAnlegen(geprueft.wert, RECHTSTEXTE_VERSION)
      vergissWunsch()
      fertig(vergeben)
    } catch (f) {
      setFehler(fehlerCode(f))
      setLaeuft(false)
    }
  }

  const adressText: Partial<Record<AdressStand, string>> = {
    pruefen: t('registrieren.adressePruefen'),
    frei: t('registrieren.adresseFrei'),
    vergeben: t('registrieren.adresseVergeben'),
    ungueltig: t('fehler.adresse-ungueltig'),
    reserviert: t('fehler.adresse-reserviert'),
  }

  return (
    <form className="formular-inhalt" onSubmit={absenden}>
      <p className="schritt">{t('registrieren.schritt', { nr: 3 })}</p>
      <h1>{t('registrieren.baeckereiTitel')}</h1>
      <label className="feld">
        <span>{t('registrieren.name')}</span>
        <input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('registrieren.nameBeispiel')} autoComplete="organization" />
      </label>
      <label className="feld">
        <span>{t('registrieren.ort')}</span>
        <input maxLength={80} value={ort} onChange={(e) => setOrt(e.target.value)} autoComplete="address-level2" />
      </label>
      <label className="feld">
        <span>{t('registrieren.adresse')}</span>
        <span className="feld-suffix">
          <input
            required
            value={adresseWirklich}
            onChange={(e) => { setSlugSelbst(true); setSlug(e.target.value.toLowerCase()) }}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-describedby="adresse-stand"
          />
          <span>.{HAUPTDOMAIN}</span>
        </span>
        <small id="adresse-stand" className={`feld-hilfe adresse-${adresse}`} aria-live="polite">
          {adressText[adresse] ?? t('registrieren.adresseHilfe')}
        </small>
      </label>
      <label className="feld">
        <span>{t('registrieren.sprache')}</span>
        <select value={sprache} onChange={(e) => setSprache(e.target.value === 'en' ? 'en' : 'de')}>
          <option value="de">Deutsch</option>
          <option value="en">English</option>
        </select>
        <small className="feld-hilfe">{t('registrieren.sprachHilfe')}</small>
      </label>
      {/* Neuer Tab, damit das halb ausgefüllte Formular stehen bleibt. */}
      <label className="ankreuzen zustimmung">
        <input type="checkbox" required checked={zugestimmt} onChange={(e) => setZugestimmt(e.target.checked)} />
        <Haken an={zugestimmt} />
        <span>
          <Trans
            t={t}
            i18nKey="registrieren.zustimmung"
            components={{
              nutzung: <a href="/nutzungsbedingungen" target="_blank" rel="noopener" />,
              avv: <a href="/auftragsverarbeitung" target="_blank" rel="noopener" />,
            }}
          />
        </span>
      </label>
      <Fehler code={fehler} />
      <div className="aktionen">
        <button type="submit" className="knopf" disabled={laeuft || adresse === 'vergeben'}>{t('registrieren.anlegen')}</button>
      </div>
    </form>
  )
}

function Fertig({ slug, schonDa }: { slug: string; schonDa: boolean }) {
  const { t } = useTranslation('konto')
  return (
    <div className="formular-inhalt">
      <h1>{schonDa ? t('registrieren.titel') : t('registrieren.fertigTitel')}</h1>
      <p className="unterzeile">{schonDa ? t('registrieren.schonBaeckerei') : t('registrieren.fertigText')}</p>
      <p className="landing-adresse hand kuli">{slug}<span className="landing-domain">.{HAUPTDOMAIN}</span></p>
      <div className="aktionen">
        <a className="knopf" href={baeckereiUrl(slug, '/verwaltung', window.location)}>{t('registrieren.zurVerwaltung')}</a>
        <a className="knopf leise" href={baeckereiUrl(slug, '/', window.location)}>{t('registrieren.zumZettel')}</a>
      </div>
      <p className="feld-hilfe">{t('registrieren.fertigAnmelden')}</p>
    </div>
  )
}
