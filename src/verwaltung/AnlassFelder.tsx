import { useTranslation } from 'react-i18next'
import { EINGABE_FUER, type Anlass } from '../shared/anlaesse'
import type { WerbungsInhalt } from './Werbung'

/** Anlass wählen, Angabe dazu, Überschrift und Satz anpassen – für Druck und Social Media gleich. */
export function AnlassFelder({ w, anlaesse }: { w: WerbungsInhalt; anlaesse: readonly Anlass[] }) {
  const { t } = useTranslation('verwaltung')
  const eingabe = EINGABE_FUER[w.anlass]
  return (
    <>
      <label className="feld">
        <span>{t('flyer.anlass')}</span>
        <select value={w.anlass} onChange={(ev) => w.waehleAnlass(ev.target.value as Anlass)}>
          {anlaesse.map((a) => <option key={a} value={a}>{t(`flyer.anlassName.${a}`)}</option>)}
        </select>
      </label>
      {eingabe === 'produkt' && w.seite.produkte.length > 0 && (
        <label className="feld">
          <span>{t('flyer.eingabe.produkt')}</span>
          <select value={w.werte.produkt} onChange={(ev) => w.setzeEingabe({ ...w.eingabe, produkt: ev.target.value })}>
            {w.seite.produkte.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
          </select>
        </label>
      )}
      {eingabe === 'ort' && (
        <label className="feld">
          <span>{t('flyer.eingabe.ort')}</span>
          <input maxLength={40} value={w.werte.ort} onChange={(ev) => w.setzeEingabe({ ...w.eingabe, ort: ev.target.value })} />
        </label>
      )}
      {w.fehlt === 'urlaub' && <p className="fehlermeldung">{t('flyer.eingabe.urlaubLeer')}</p>}
      {w.fehlt === 'produkt' && <p className="fehlermeldung">{t('flyer.eingabe.produktLeer')}</p>}
      {w.fehlt === 'google' && <p className="fehlermeldung">{t('flyer.eingabe.googleLeer')}</p>}
      <label className="feld">
        <span>{t('flyer.ueberschrift')}</span>
        <input maxLength={60} value={w.titelText} onChange={(ev) => w.setzeTitel(ev.target.value)} />
      </label>
      <label className="feld">
        <span>{t('flyer.satz')}</span>
        <textarea rows={3} maxLength={220} value={w.textText} onChange={(ev) => w.setzeText(ev.target.value)} />
      </label>
    </>
  )
}
