import { m } from 'motion/react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useLocale } from '../i18n/useFormat'
import { datumKurz, datumLang, euro, uhr, wochentag } from '../shared/format'
import type { Lieferdaten } from '../lib/lieferdaten'
import { backbeginn, bestellschluss, uhrzeit } from '../shared/liefertage'
import { summen } from '../shared/preise'
import type { BaeckereiSeite, Warenkorb } from '../shared/typen'
import { Briefmarke } from './Marke'
import { Stempel } from './Stempel'

interface Props {
  b: BaeckereiSeite
  nummer: string
  korb: Warenkorb
  daten: Lieferdaten
  liefertag: Date
  demo: boolean
  /** Seite zum Ansehen und Stornieren (mit Schlüssel); nur bei echten Bestellungen. */
  link?: string
  neu: () => void
}

const ics = (text: string) => text.replace(/[\\,;]/g, (z) => `\\${z}`).replace(/\n/g, '\\n')

function kalender(tag: Date, zeit: string, minuten: number, nummer: string, titel: string): string {
  const [h, mi] = uhrzeit(zeit)
  const start = new Date(tag)
  start.setHours(h, mi, 0, 0)
  const ende = new Date(start.getTime() + minuten * 60_000)
  const zwei = (n: number) => String(n).padStart(2, '0')
  const f = (d: Date) => `${d.getFullYear()}${zwei(d.getMonth() + 1)}${zwei(d.getDate())}T${zwei(d.getHours())}${zwei(d.getMinutes())}00`
  // Die Lieferzeit gilt in Wien (TZID), egal wo das Handy gerade steht. DTSTAMP verlangt der
  // Standard; Outlook lehnt Termine ohne ab.
  const stempel = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
  const text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//semmelpost//zettel//DE', 'BEGIN:VEVENT', `UID:${nummer}@semmelpost`, `DTSTAMP:${stempel}`,
    `DTSTART;TZID=Europe/Vienna:${f(start)}`, `DTEND;TZID=Europe/Vienna:${f(ende)}`, `SUMMARY:${ics(titel)}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(text)}`
}

/** Der abgerissene Abschnitt, den man nach dem Abgeben behält. */
export function Abriss({ b, nummer, korb, daten, liefertag, demo, link, neu }: Props) {
  const { t } = useTranslation('shop')
  const loc = useLocale()
  const e = b.einstellungen
  const s = summen(korb, b.produkte, e)
  const nachId = new Map(b.produkte.map((p) => [p.id, p]))
  const vorname = daten.name.trim().split(/\s+/)[0]
  const tag = wochentag(liefertag, loc)
  const schluss = bestellschluss(liefertag, e)
  // Der Zettel verschwindet beim Abgeben samt dem Knopf, der den Fokus hatte. Ohne Fokus hier landen
  // Tastatur und Screenreader am Seitenanfang und erfahren nicht, dass die Bestellung angenommen ist.
  // Eine Live-Region hilft dabei nicht verlässlich, weil sie mit dem Inhalt zusammen eingefügt wird.
  const ueberschrift = useRef<HTMLHeadingElement>(null)
  useEffect(() => { ueberschrift.current?.focus({ preventScroll: true }) }, [])
  return (
    <m.section
      className="abriss"
      initial={{ y: 80, opacity: 0, rotate: 3 }}
      animate={{ y: 0, opacity: 1, rotate: -1 }}
      transition={{ type: 'spring', stiffness: 90, damping: 14, delay: 0.2 }}
    >
      <div className="abriss-kopf">
        <span className="abriss-label">{t('abriss.label')}</span>
        <span className="abriss-nr">{nummer}</span>
      </div>
      <Stempel drehung={-8} verzoegerung={0.9}>{t('abriss.angenommen')}</Stempel>
      <h2 ref={ueberschrift} tabIndex={-1} className="hand gross-hand">{vorname ? t('abriss.danke', { name: vorname, tag }) : t('abriss.dankeOhneName', { tag })}</h2>
      <dl className="abriss-daten">
        <dt>{t('abriss.wann')}</dt><dd>{t('abriss.wannWert', { tag: datumLang(liefertag, loc), uhr: daten.zeit })}</dd>
        <dt>{t('abriss.wohin')}</dt><dd>{daten.strasse} {daten.hausnummer}{daten.stock && `/${daten.stock}`}, {daten.plz}</dd>
        <dt>{t('abriss.was')}</dt>
        <dd>{Object.entries(korb).map(([id, n]) => `${n}× ${nachId.get(id)?.name ?? id}`).join(', ')}</dd>
        <dt>{t('abriss.zahlen')}</dt><dd>{t('abriss.zahlenWert', { betrag: euro(s.gesamt, loc), art: t(`wohin.${daten.zahlung}`) })}</dd>
        {daten.abo && (<><dt>{t('abriss.abo')}</dt><dd>{t('abriss.aboWert', { tag })}</dd></>)}
      </dl>
      <ol className="abriss-ablauf">
        <li><strong>{datumKurz(schluss, loc)} {uhr(schluss, loc)}</strong> {t('abriss.ablaufSchluss')}</li>
        <li><strong>{uhr(backbeginn(liefertag, e), loc)}</strong> {t('abriss.ablaufBackstube')}</li>
        <li><strong>{daten.zeit}</strong> {t('abriss.ablaufLieferung')}</li>
      </ol>
      {daten.email && <p className="abriss-mail">{t('abriss.bestaetigung', { email: daten.email })}</p>}
      {/* Den Link zum Abo gibt es nur in der E-Mail – über ihn wird das Abo bestätigt (Double-Opt-In). */}
      {daten.abo && !demo && <p className="abriss-mail">{t('abriss.aboBestaetigen')}</p>}
      <div className="abriss-aktionen">
        <a className="knopf" href={kalender(liefertag, daten.zeit, e.fensterMinuten, nummer, t('abriss.kalenderTitel', { name: b.name }))} download="semmelpost.ics">{t('abriss.kalender')}</a>
        {link && <Link className="knopf leise" to={link}>{t('abriss.ansehen')}</Link>}
        <button type="button" className="knopf leise" onClick={neu}>{t('abriss.neu')}</button>
      </div>
      <Briefmarke className="abriss-marke" />
      {demo && <p className="kleingedruckt">{t('rechnung.demo')}</p>}
    </m.section>
  )
}
