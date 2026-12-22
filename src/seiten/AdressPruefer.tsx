import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { merkeWunsch } from '../lib/wunsch'
import { HAUPTDOMAIN } from '../lib/ziel'
import { istReserviert, istSlug, slugAus } from '../shared/subdomain'

type Stand = 'leer' | 'pruefen' | 'frei' | 'vergeben' | 'reserviert' | 'ungueltig' | 'fehler'

/** Ausweichadressen, wenn die gewünschte vergeben ist – nur gültige, nicht reservierte. */
export function vorschlaege(slug: string): string[] {
  const kern = slug.replace(/^baeckerei-|-baeckerei$/g, '')
  return [`baeckerei-${kern}`, `${kern}-baeckerei`, `${kern}-backstube`, `${kern}-brot`]
    .filter((s, i, alle) => s !== slug && alle.indexOf(s) === i && istSlug(s) && !istReserviert(s))
}

/**
 * Wie bei einer Domain: Name eintippen, sehen, welche Adresse daraus wird, und prüfen, ob sie
 * frei ist. Firestore wird erst beim Prüfen geladen – wer nur die Startseite liest, braucht es
 * nicht. Gesichert ist die Adresse erst, wenn die Bäckerei angelegt ist (Registrierung, Schritt 3).
 * Wird vorgerendert (Landing.tsx): beim Rendern kein window, document oder Speicher.
 */
export function AdressPruefer() {
  const { t } = useTranslation('landing')
  const [name, setName] = useState('')
  const [eigeneAdresse, setEigeneAdresse] = useState<string | null>(null)
  const [stand, setStand] = useState<Stand>('leer')
  const [frei, setFrei] = useState<string[]>([])

  const slug = eigeneAdresse ?? slugAus(name)

  const aendern = (wert: string) => {
    setName(wert)
    setEigeneAdresse(null)
    setStand('leer')
    setFrei([])
  }

  const pruefen = async (e: FormEvent) => {
    e.preventDefault()
    if (!slug || !istSlug(slug)) return setStand('ungueltig')
    if (istReserviert(slug)) return setStand('reserviert')
    setStand('pruefen')
    setFrei([])
    try {
      const { adresseFrei } = await import('../services/baeckereien')
      if (await adresseFrei(slug)) return setStand('frei')
      setStand('vergeben')
      const andere = vorschlaege(slug)
      const ergebnisse = await Promise.all(andere.map((s) => adresseFrei(s).catch(() => false)))
      setFrei(andere.filter((_, i) => ergebnisse[i]).slice(0, 3))
    } catch {
      setStand('fehler')
    }
  }

  const sichern = () => merkeWunsch({ name: name.trim(), slug })

  return (
    <div className="adress-pruefer">
      <form onSubmit={pruefen}>
        {/* Kein <label> um alles: Es schlösse den Knopf ein, und das Feld hieße für Screenreader „… Prüfen“. */}
        <div className="feld">
          <span id="pruefer-name">{t('pruefer.name')}</span>
          <span className="pruefer-zeile">
            <input
              aria-labelledby="pruefer-name"
              value={name}
              onChange={(e) => aendern(e.target.value)}
              placeholder={t('pruefer.beispiel')}
              maxLength={80}
              autoComplete="organization"
              aria-describedby="pruefer-stand"
            />
            <button type="submit" className="knopf" disabled={stand === 'pruefen' || !name.trim()}>
              {stand === 'pruefen' ? t('pruefer.laeuft') : t('pruefer.pruefen')}
            </button>
          </span>
        </div>
      </form>

      <p className="landing-adresse hand kuli">
        <span className="unsichtbar">{t('pruefer.adresseLabel')}: </span>
        {slug || t('adresse')}<span className="landing-domain">.{HAUPTDOMAIN}</span>
      </p>

      <div id="pruefer-stand" aria-live="polite" className="pruefer-stand">
        {stand === 'frei' && (
          <>
            <p className="erfolg">{t('pruefer.frei', { adresse: `${slug}.${HAUPTDOMAIN}` })}</p>
            <a className="knopf" href="/registrieren" onClick={sichern}>{t('pruefer.sichern')}</a>
            <p className="feld-hilfe">{t('pruefer.sichernHilfe')}</p>
          </>
        )}
        {stand === 'vergeben' && (
          <>
            <p className="fehlermeldung">{t('pruefer.vergeben', { adresse: `${slug}.${HAUPTDOMAIN}` })}</p>
            {frei.length > 0 && (
              <div className="pruefer-vorschlaege">
                <span className="feld-hilfe">{t('pruefer.vorschlaege')}</span>
                {frei.map((s) => (
                  <button key={s} type="button" className="knopf klein leise" onClick={() => { setEigeneAdresse(s); setStand('frei'); setFrei([]) }}>
                    {s}.{HAUPTDOMAIN}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        {stand === 'reserviert' && <p className="fehlermeldung">{t('pruefer.reserviert')}</p>}
        {stand === 'ungueltig' && <p className="fehlermeldung">{t('pruefer.ungueltig')}</p>}
        {stand === 'fehler' && <p className="fehlermeldung">{t('pruefer.fehler')}</p>}
      </div>
    </div>
  )
}
