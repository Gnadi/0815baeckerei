import { AnimatePresence, m } from 'motion/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { imGebiet, type Lieferdaten } from '../lib/lieferdaten'
import { GRENZEN_LIEFERDATEN as G, trenneHausnummer } from '../shared/bestellung'
import type { Einstellungen, Zahlart } from '../shared/typen'
import { Haken, Kreis } from './Kreis'

interface Props {
  d: Lieferdaten
  setze: <K extends keyof Lieferdaten>(k: K, v: Lieferdaten[K]) => void
  e: Einstellungen
  /** „Samstag“ – der Wochentag des gewählten Liefertags, fürs Abo. */
  wochentag: string
  merken: boolean
  setzeMerken: (an: boolean) => void
  /** Gibt es eine gemerkte Adresse, lässt sie sich hier löschen. */
  vergessen?: () => void
}

export function Lieferung({ d, setze, e, wochentag, merken, setzeMerken, vergessen }: Props) {
  const { t } = useTranslation('shop')
  const gebiet = e.liefergebiet
  const zahlarten: Zahlart[] = e.kartenzahlung ? ['bar', 'karte'] : ['bar']
  // Erst nach dem Verlassen des Felds prüfen: Beim Tippen ist „Haup“ noch keine Straße im Gebiet, und der Hinweis
  // würde bei jedem Buchstaben aufblinken.
  const [strasseFertig, setStrasseFertig] = useState(d.strasse.trim() !== '')
  const ausserhalb = strasseFertig && d.strasse.trim().length > 1 && !imGebiet(d, gebiet)
  const strasseVerlassen = () => {
    const getrennt = trenneHausnummer(d.strasse, d.hausnummer)
    if (getrennt.hausnummer !== d.hausnummer) {
      setze('strasse', getrennt.strasse)
      setze('hausnummer', getrennt.hausnummer)
    }
    setStrasseFertig(true)
  }
  return (
    <div className="lieferung">
      <div className="feld-reihe zweispaltig">
        <label className="feld">
          <span>{t('wohin.name')}</span>
          <input required autoComplete="name" minLength={G.name[0]} maxLength={G.name[1]} value={d.name} onChange={(ev) => setze('name', ev.target.value)} />
        </label>
        <label className="feld">
          <span>{t('wohin.email')}</span>
          <input required type="email" autoComplete="email" inputMode="email" maxLength={G.email[1]} value={d.email} onChange={(ev) => setze('email', ev.target.value)} />
          <small className="feld-hilfe">{t('wohin.emailHilfe')}</small>
        </label>
      </div>
      <label className="feld">
        <span>{t('wohin.strasse')}</span>
        <input required autoComplete="address-line1" minLength={G.strasse[0]} maxLength={G.strasse[1]} list={gebiet.strassen.length ? 'gebiet-strassen' : undefined}
          value={d.strasse} onChange={(ev) => { setze('strasse', ev.target.value); setStrasseFertig(false) }} onBlur={strasseVerlassen}
          placeholder={t('wohin.strasseBeispiel')} aria-describedby="gebiet-hinweis" aria-invalid={ausserhalb || undefined} />
        {gebiet.strassen.length > 0 && (
          <datalist id="gebiet-strassen">
            {gebiet.strassen.map((s) => <option key={s} value={s} />)}
          </datalist>
        )}
      </label>
      <div className="feld-reihe adresse-klein">
        <label className="feld">
          <span>{t('wohin.nr')}</span>
          <input required maxLength={G.hausnummer[1]} value={d.hausnummer} onChange={(ev) => setze('hausnummer', ev.target.value)} autoComplete="off" />
        </label>
        <label className="feld">
          <span>{t('wohin.stock')}</span>
          <input maxLength={G.stock[1]} value={d.stock} onChange={(ev) => setze('stock', ev.target.value)} placeholder={t('wohin.stockBeispiel')} autoComplete="off" />
        </label>
        <label className="feld">
          <span>{t('wohin.plz')}</span>
          {gebiet.plz.length > 0 ? (
            <select required value={d.plz} onChange={(ev) => setze('plz', ev.target.value)} autoComplete="postal-code">
              <option value="" disabled>{t('wohin.plzWaehlen')}</option>
              {gebiet.plz.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          ) : (
            <input required inputMode="numeric" autoComplete="postal-code" minLength={G.plz[0]} maxLength={G.plz[1]} value={d.plz} onChange={(ev) => setze('plz', ev.target.value)} />
          )}
        </label>
      </div>
      <label className="feld">
        <span>{t('wohin.telefon')} <em>{t('wohin.optional')}</em></span>
        <input type="tel" autoComplete="tel" maxLength={G.telefon[1]} value={d.telefon} onChange={(ev) => setze('telefon', ev.target.value)} />
      </label>
      {/* Der Bereich steht immer da, damit Screenreader den Hinweis ansagen, sobald er erscheint. */}
      <div id="gebiet-hinweis" role="status">
        <AnimatePresence>
          {ausserhalb && (
            <m.p className="hand kuli runde-hinweis" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
              {t('wohin.ausserhalb')}
            </m.p>
          )}
        </AnimatePresence>
      </div>
      <label className="feld">
        <span>{t('wohin.hinweis')} <em>{t('wohin.optional')}</em></span>
        <input maxLength={G.hinweis[1]} value={d.hinweis} onChange={(ev) => setze('hinweis', ev.target.value)} placeholder={t('wohin.hinweisBeispiel')} />
      </label>

      <fieldset className="kreis-gruppe">
        <legend>{t('wohin.zeit')} <em>{t('wohin.zeitHilfe', { minuten: e.fensterMinuten })}</em></legend>
        <div className="kreis-optionen">
          {e.zeitfenster.map((z) => (
            <label key={z} className="kreis-option zeit">
              <input type="radio" name="zeit" checked={d.zeit === z} onChange={() => setze('zeit', z)} />
              <span>{z}</span>
              <Kreis an={d.zeit === z} />
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="kreis-gruppe">
        <legend>{t('wohin.zahlen')}</legend>
        <div className="kreis-optionen">
          {zahlarten.map((art) => (
            <label key={art} className="kreis-option">
              <input type="radio" name="zahlung" checked={d.zahlung === art} onChange={() => setze('zahlung', art)} />
              <span>{t(`wohin.${art}`)}</span>
              <Kreis an={d.zahlung === art} />
            </label>
          ))}
        </div>
      </fieldset>

      <label className="ankreuzen">
        <input type="checkbox" checked={d.abo} onChange={(ev) => setze('abo', ev.target.checked)} />
        <Haken an={d.abo} />
        <span>{t('wohin.abo', { tag: wochentag })} <em>{t('wohin.aboHilfe')}</em></span>
      </label>
      <label className="ankreuzen">
        <input type="checkbox" checked={d.erinnern} onChange={(ev) => setze('erinnern', ev.target.checked)} />
        <Haken an={d.erinnern} />
        <span>{t('wohin.erinnern')}</span>
      </label>
      <label className="ankreuzen">
        <input type="checkbox" checked={merken} onChange={(ev) => setzeMerken(ev.target.checked)} />
        <Haken an={merken} />
        <span>{t('wohin.merken')}</span>
      </label>
      {vergessen && <button type="button" className="link-knopf" onClick={vergessen}>{t('wohin.vergessen')}</button>}
    </div>
  )
}
