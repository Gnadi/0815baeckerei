import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Fehler } from '../components/Fehler'
import { plattformUrl } from '../lib/ziel'
import { abmelden } from '../services/konto'
import { fehlerCode } from '../services/fehlergrund'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import { baeckereiLoeschen, kontoLoeschen } from '../services/team'

const zurPlattform = () => { window.location.href = plattformUrl(window.location) }

/**
 * Selbst löschen (DSGVO Art. 17): die Bäckerei – nur Inhaber:innen, mit ihrer Adresse als Bestätigung –
 * und das eigene Konto. Was dabei passiert, steht in functions/src/loeschen.ts.
 */
export function Loeschen({ b }: { b: VerwalteteBaeckerei }) {
  const { t } = useTranslation('verwaltung')
  const [bestaetigung, setBestaetigung] = useState('')
  const [fehler, setFehler] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const inhaber = b.mitgliedschaft.rolle === 'inhaber'

  const baeckereiWeg = async (ev: FormEvent) => {
    ev.preventDefault()
    if (bestaetigung.trim() !== b.slug || laeuft) return
    setFehler(null)
    setLaeuft(true)
    try {
      await baeckereiLoeschen({ baeckereiId: b.id, slug: bestaetigung.trim() })
      zurPlattform()
    } catch (f) {
      setFehler(fehlerCode(f))
      setLaeuft(false)
    }
  }

  const kontoWeg = async () => {
    if (laeuft || !window.confirm(t('loeschen.kontoFrage'))) return
    setFehler(null)
    setLaeuft(true)
    try {
      await kontoLoeschen({})
      await abmelden().catch(() => {})
      zurPlattform()
    } catch (f) {
      setFehler(fehlerCode(f))
      setLaeuft(false)
    }
  }

  return (
    <section className="verwaltung-abschnitt">
      <h2>{t('loeschen.titel')}</h2>
      {inhaber && (
        <form onSubmit={baeckereiWeg}>
          <p className="feld-hilfe">{t('loeschen.baeckereiText')}</p>
          <label className="feld">
            <span>{t('loeschen.bestaetigen', { slug: b.slug })}</span>
            <input value={bestaetigung} onChange={(e) => setBestaetigung(e.target.value)} autoComplete="off" spellCheck={false} />
          </label>
          <button type="submit" className="knopf gefahr" disabled={bestaetigung.trim() !== b.slug || laeuft}>{t('loeschen.baeckerei')}</button>
        </form>
      )}
      <p className="feld-hilfe">{t(inhaber ? 'loeschen.kontoTextInhaber' : 'loeschen.kontoText')}</p>
      <Fehler code={fehler} />
      <button type="button" className="link-knopf gefahr" disabled={laeuft} onClick={kontoWeg}>{t('loeschen.konto')}</button>
    </section>
  )
}
