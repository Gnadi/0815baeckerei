import { useState, type FormEvent } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { baeckereiUrl, HAUPTDOMAIN } from '../lib/ziel'
import { istSlug } from '../shared/subdomain'
import { Fehler } from '../components/Fehler'
import { Seitenblatt } from '../components/Seitenblatt'

/**
 * Anmelden auf der Hauptdomain heißt: zur Adresse der eigenen Bäckerei wechseln. Eine
 * Anmeldung gilt nur für die Adresse, auf der sie passiert; hier anzumelden und dann
 * weiterzuschicken hieße, sich zweimal anzumelden.
 */
export default function AnmeldenPlattform() {
  const { t } = useTranslation('konto')
  const [slug, setSlug] = useState('')
  const [fehler, setFehler] = useState<string | null>(null)

  const weiter = (e: FormEvent) => {
    e.preventDefault()
    const s = slug.trim().toLowerCase().replace(new RegExp(`\\.${HAUPTDOMAIN.replace(/\./g, '\\.')}.*$`), '')
    if (!istSlug(s)) return setFehler('adresse-ungueltig')
    window.location.href = baeckereiUrl(s, '/verwaltung', window.location)
  }

  return (
    <Seitenblatt>
      <form className="formular-inhalt" onSubmit={weiter}>
        <h1>{t('anmelden.titel')}</h1>
        <p className="unterzeile">{t('anmelden.text')}</p>
        <label className="feld">
          <span>{t('anmelden.adresse')}</span>
          <span className="feld-suffix">
            <input required value={slug} onChange={(e) => setSlug(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
            <span>.{HAUPTDOMAIN}</span>
          </span>
        </label>
        <Fehler code={fehler} />
        <div className="aktionen">
          <button type="submit" className="knopf">{t('anmelden.weiter')}</button>
        </div>
        <p className="feld-hilfe"><Trans t={t} i18nKey="anmelden.keineBaeckerei" components={{ a: <Link to="/registrieren" /> }} /></p>
      </form>
    </Seitenblatt>
  )
}
