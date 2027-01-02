import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Fehler } from '../components/Fehler'
import { fehlerCode } from '../services/fehlergrund'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import { kundendatenAnsehen, kundendatenLoeschen } from '../services/team'

/**
 * Auskunft und Löschung für die Kundschaft (DSGVO Art. 15 und 17). Die Bäckerei ist verantwortlich und
 * muss beides können, ohne in die Firebase-Konsole zu gehen. Was dahinter passiert: functions/src/kundendaten.ts.
 */
export function Kundendaten({ b }: { b: VerwalteteBaeckerei }) {
  const { t } = useTranslation('verwaltung')
  const [email, setEmail] = useState('')
  const [fehler, setFehler] = useState<string | null>(null)
  const [meldung, setMeldung] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)

  const los = async (art: 'auskunft' | 'loeschen') => {
    const adresse = email.trim()
    if (!adresse || laeuft) return
    if (art === 'loeschen' && !window.confirm(t('kundendaten.loeschenFrage', { email: adresse }))) return
    setFehler(null)
    setMeldung(null)
    setLaeuft(true)
    try {
      if (art === 'auskunft') {
        const daten = await kundendatenAnsehen({ baeckereiId: b.id, email: adresse })
        const url = URL.createObjectURL(new Blob([JSON.stringify({ email: adresse, ...daten, ok: undefined }, null, 2)], { type: 'application/json' }))
        const a = document.createElement('a')
        a.href = url
        a.download = `auskunft-${b.slug}.json`
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
        setMeldung(t('kundendaten.gefunden', { bestellungen: daten.bestellungen.length, abos: daten.abos.length, firmen: daten.firmen.length }))
      } else {
        const e = await kundendatenLoeschen({ baeckereiId: b.id, email: adresse })
        setMeldung(t('kundendaten.geloescht', { bestellungen: e.bestellungen, abos: e.abos }))
        setEmail('')
      }
    } catch (f) {
      setFehler(fehlerCode(f))
    } finally {
      setLaeuft(false)
    }
  }

  return (
    <section className="verwaltung-abschnitt">
      <h2>{t('kundendaten.titel')}</h2>
      <p className="feld-hilfe">{t('kundendaten.text')}</p>
      <form onSubmit={(ev: FormEvent) => { ev.preventDefault(); los('auskunft') }}>
        <label className="feld">
          <span>{t('kundendaten.email')}</span>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
        </label>
        <Fehler code={fehler} />
        {meldung && <p className="feld-hilfe" role="status">{meldung}</p>}
        <div className="knopf-reihe">
          <button type="submit" className="knopf klein" disabled={laeuft || !email.trim()}>{t('kundendaten.auskunft')}</button>
          <button type="button" className="link-knopf gefahr" disabled={laeuft || !email.trim()} onClick={() => los('loeschen')}>{t('kundendaten.loeschen')}</button>
        </div>
      </form>
    </section>
  )
}
