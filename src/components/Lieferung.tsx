import { AnimatePresence, m } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { imGebiet, type Lieferdaten } from '../lib/lieferdaten'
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
  /** Abos gibt es erst, wenn Phase 5 sie wirklich wiederholt; bis dahin nur in der Demo. */
  aboMoeglich: boolean
}

export function Lieferung({ d, setze, e, wochentag, merken, setzeMerken, aboMoeglich }: Props) {
  const { t } = useTranslation('shop')
  const gebiet = e.liefergebiet
  const zahlarten: Zahlart[] = e.kartenzahlung ? ['bar', 'karte'] : ['bar']
  const ausserhalb = d.strasse.trim().length > 3 && !imGebiet(d, gebiet)
  return (
    <div className="lieferung">
      <div className="feld-reihe zweispaltig">
        <label className="feld">
          <span>{t('wohin.name')}</span>
          <input required autoComplete="name" value={d.name} onChange={(ev) => setze('name', ev.target.value)} />
        </label>
        <label className="feld">
          <span>{t('wohin.email')}</span>
          <input required type="email" autoComplete="email" inputMode="email" value={d.email} onChange={(ev) => setze('email', ev.target.value)} />
          <small className="feld-hilfe">{t('wohin.emailHilfe')}</small>
        </label>
      </div>
      <div className="feld-reihe adresse">
        <label className="feld">
          <span>{t('wohin.strasse')}</span>
          <input required autoComplete="address-line1" list={gebiet.strassen.length ? 'gebiet-strassen' : undefined} value={d.strasse} onChange={(ev) => setze('strasse', ev.target.value)} placeholder={t('wohin.strasseBeispiel')} />
          {gebiet.strassen.length > 0 && (
            <datalist id="gebiet-strassen">
              {gebiet.strassen.map((s) => <option key={s} value={s} />)}
            </datalist>
          )}
        </label>
        <label className="feld klein">
          <span>{t('wohin.nr')}</span>
          <input required value={d.hausnummer} onChange={(ev) => setze('hausnummer', ev.target.value)} autoComplete="off" />
        </label>
        <label className="feld klein">
          <span>{t('wohin.stock')}</span>
          <input value={d.stock} onChange={(ev) => setze('stock', ev.target.value)} placeholder="2/7" autoComplete="off" />
        </label>
      </div>
      <div className="feld-reihe zweispaltig">
        <label className="feld">
          <span>{t('wohin.plz')}</span>
          {gebiet.plz.length > 0 ? (
            <select required value={d.plz} onChange={(ev) => setze('plz', ev.target.value)} autoComplete="postal-code">
              <option value="" disabled>{t('wohin.plzWaehlen')}</option>
              {gebiet.plz.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          ) : (
            <input required inputMode="numeric" autoComplete="postal-code" value={d.plz} onChange={(ev) => setze('plz', ev.target.value)} />
          )}
        </label>
        <label className="feld">
          <span>{t('wohin.telefon')} <em>{t('wohin.optional')}</em></span>
          <input type="tel" autoComplete="tel" value={d.telefon} onChange={(ev) => setze('telefon', ev.target.value)} />
        </label>
      </div>
      <AnimatePresence>
        {ausserhalb && (
          <m.p className="hand kuli runde-hinweis" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
            {t('wohin.ausserhalb')}
          </m.p>
        )}
      </AnimatePresence>
      <label className="feld">
        <span>{t('wohin.hinweis')} <em>{t('wohin.optional')}</em></span>
        <input value={d.hinweis} onChange={(ev) => setze('hinweis', ev.target.value)} placeholder={t('wohin.hinweisBeispiel')} />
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

      {aboMoeglich && (
        <label className="ankreuzen">
          <input type="checkbox" checked={d.abo} onChange={(ev) => setze('abo', ev.target.checked)} />
          <Haken an={d.abo} />
          <span>{t('wohin.abo', { tag: wochentag })} <em>{t('wohin.aboHilfe')}</em></span>
        </label>
      )}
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
    </div>
  )
}
