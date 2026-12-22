import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { anmelden, passwortVergessen, setzeMailSprache } from '../services/konto'
import { fehlerCode } from '../services/fehlergrund'
import { Fehler } from '../components/Fehler'
import { GoogleKnopf } from './GoogleKnopf'

interface Props {
  titel: string
  text?: string
  /** Seite, auf die der Link in der Passwort-E-Mail zurückführt (Hauptdomain). */
  weiter: string
  /** Schlägt Google dieses Konto vor (Einladungen). */
  emailHinweis?: string
}

/** E-Mail und Passwort, mit „Passwort vergessen“, oder Google. Was nach der Anmeldung kommt, entscheidet die Seite. */
export function AnmeldeFormular({ titel, text, weiter, emailHinweis }: Props) {
  const { t, i18n } = useTranslation('konto')
  const [modus, setModus] = useState<'anmelden' | 'vergessen' | 'gesendet'>('anmelden')
  const [email, setEmail] = useState('')
  const [passwort, setPasswort] = useState('')
  const [fehler, setFehler] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)

  const absenden = async (e: FormEvent) => {
    e.preventDefault()
    setFehler(null)
    setLaeuft(true)
    try {
      if (modus === 'anmelden') await anmelden(email, passwort)
      else {
        setzeMailSprache(i18n.language)
        await passwortVergessen(email, weiter)
        setModus('gesendet')
      }
    } catch (f) {
      setFehler(fehlerCode(f))
    } finally {
      setLaeuft(false)
    }
  }

  if (modus === 'gesendet') {
    return (
      <div className="formular-inhalt">
        <h1>{t('anmelden.vergessen')}</h1>
        <p className="erfolg">{t('anmelden.vergessenGesendet')}</p>
        <button type="button" className="link-knopf" onClick={() => setModus('anmelden')}>{t('anmelden.zurueck')}</button>
      </div>
    )
  }

  return (
    <form className="formular-inhalt" onSubmit={absenden}>
      <h1>{modus === 'anmelden' ? titel : t('anmelden.vergessen')}</h1>
      <p className="unterzeile">{modus === 'anmelden' ? text : t('anmelden.vergessenText')}</p>
      <label className="feld">
        <span>{t('email')}</span>
        <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      {modus === 'anmelden' && (
        <label className="feld">
          <span>{t('passwort')}</span>
          <input type="password" required autoComplete="current-password" value={passwort} onChange={(e) => setPasswort(e.target.value)} />
        </label>
      )}
      <Fehler code={fehler} />
      <div className="aktionen">
        <button type="submit" className="knopf" disabled={laeuft}>{modus === 'anmelden' ? t('anmelden.knopf') : t('anmelden.vergessenKnopf')}</button>
        <button type="button" className="link-knopf" onClick={() => { setFehler(null); setModus(modus === 'anmelden' ? 'vergessen' : 'anmelden') }}>
          {modus === 'anmelden' ? t('anmelden.vergessen') : t('anmelden.zurueck')}
        </button>
      </div>
      {modus === 'anmelden' && <GoogleKnopf emailHinweis={emailHinweis} />}
    </form>
  )
}
