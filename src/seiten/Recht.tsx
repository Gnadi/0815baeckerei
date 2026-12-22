import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { BETREIBER, betreiberVollstaendig } from '../config/betreiber'
import { Seitenblatt } from '../components/Seitenblatt'
import { LINK_PERSONENDATEN_TAGE, LOESCHFRISTEN } from '../shared/fristen'
import { ausSchluessel } from '../shared/zeit'
import { RECHTSTEXTE_VERSION } from '../shared/recht'

// Impressum und Datenschutzerklärung von Semmelpost selbst. Die Bäckereien haben ihr eigenes
// Impressum (src/shop/ImpressumSeite.tsx); die Datenschutzerklärung gilt für alle Zettel und
// liegt deshalb auch unter jeder Bäckerei-Adresse (/datenschutz).

/** Wann der Text zuletzt geändert wurde – bei jeder inhaltlichen Änderung anpassen. */
const STAND = new Date(2026, 11, 22)

function useTitel(titel: string) {
  useEffect(() => { document.title = `${titel} · Semmelpost` }, [titel])
}

export function PlattformImpressum() {
  const { t } = useTranslation('recht')
  useTitel(t('impressum.titel'))
  const b = BETREIBER
  return (
    <Seitenblatt>
      <div className="formular-inhalt">
        <h1>{t('impressum.titel')}</h1>
        <p className="unterzeile">{t('impressum.unterzeile')}</p>
        {!betreiberVollstaendig() && <p className="fehlermeldung">{t('impressum.fehlt')}</p>}
        <dl className="abriss-daten impressum">
          {b.name && (<><dt>{t('impressum.betreiber')}</dt><dd>{b.name}</dd></>)}
          {b.anschrift && (<><dt>{t('impressum.anschrift')}</dt><dd>{b.anschrift}</dd></>)}
          {b.email && (<><dt>{t('impressum.email')}</dt><dd><a href={`mailto:${b.email}`}>{b.email}</a></dd></>)}
          {b.uid && (<><dt>{t('impressum.uid')}</dt><dd>{b.uid}</dd></>)}
          {b.firmenbuch && (<><dt>{t('impressum.firmenbuch')}</dt><dd>{b.firmenbuch}</dd></>)}
          {b.behoerde && (<><dt>{t('impressum.behoerde')}</dt><dd>{b.behoerde}</dd></>)}
        </dl>
        <a className="link-knopf" href="/">{t('zurueck')}</a>
      </div>
    </Seitenblatt>
  )
}

const ABSCHNITTE = ['wer', 'bestellen', 'konto', 'schutz', 'empfaenger', 'dauer', 'geraet', 'rechte'] as const

/** Datenschutzerklärung; `zurueck` führt zur Startseite bzw. zum Zettel der Bäckerei. */
export function Datenschutz({ zurueck = '/', zurueckText }: { zurueck?: string; zurueckText?: string }) {
  const { t, i18n } = useTranslation('recht')
  useTitel(t('datenschutz.titel'))
  const werte = {
    betreiber: BETREIBER.name || '—',
    email: BETREIBER.email || '—',
    maildienst: BETREIBER.maildienst || '—',
    bestellungen: LOESCHFRISTEN.bestellungenMonate,
    abos: LOESCHFRISTEN.abosMonate,
    linkTage: LINK_PERSONENDATEN_TAGE,
  }
  return (
    <Seitenblatt breit>
      <div className="formular-inhalt recht">
        <h1>{t('datenschutz.titel')}</h1>
        <p className="unterzeile">{t('datenschutz.unterzeile')}</p>
        {!betreiberVollstaendig() && <p className="fehlermeldung">{t('impressum.fehlt')}</p>}
        {ABSCHNITTE.map((a) => (
          <section key={a}>
            <h2>{t(`datenschutz.abschnitte.${a}.titel`)}</h2>
            <p>{t(`datenschutz.abschnitte.${a}.text`, werte)}</p>
          </section>
        ))}
        <p className="feld-hilfe">{t('datenschutz.stand', { datum: STAND.toLocaleDateString(i18n.language === 'en' ? 'en-GB' : 'de-AT', { dateStyle: 'long' }) })}</p>
        <a className="link-knopf" href={zurueck}>{zurueckText ?? t('zurueck')}</a>
      </div>
    </Seitenblatt>
  )
}

const NUTZUNG = ['geltung', 'leistung', 'pflichten', 'inhalte', 'melden', 'sperre', 'aenderungen', 'daten', 'haftung', 'recht'] as const
const AVV = ['gegenstand', 'art', 'weisung', 'vertraulichkeit', 'sicherheit', 'unterauftrag', 'unterstuetzung', 'loeschung', 'nachweis', 'schluss'] as const

/**
 * Nutzungsbedingungen und Auftragsverarbeitungsvertrag für Bäckereien. Die Fassung steht in
 * RECHTSTEXTE_VERSION; ihr stimmt man beim Anlegen einer Bäckerei zu.
 */
function Vertragstext({ bereich, abschnitte }: { bereich: 'nutzung' | 'avv'; abschnitte: readonly string[] }) {
  const { t, i18n } = useTranslation('recht')
  useTitel(t(`${bereich}.titel`))
  const werte = { betreiber: BETREIBER.name || '—', email: BETREIBER.email || '—', maildienst: BETREIBER.maildienst || '—' }
  const fassung = ausSchluessel(RECHTSTEXTE_VERSION) ?? new Date()
  return (
    <Seitenblatt breit>
      <div className="formular-inhalt recht">
        <h1>{t(`${bereich}.titel`)}</h1>
        <p className="unterzeile">{t(`${bereich}.unterzeile`, werte)}</p>
        {!betreiberVollstaendig() && <p className="fehlermeldung">{t('impressum.fehlt')}</p>}
        {abschnitte.map((a) => (
          <section key={a}>
            <h2>{t(`${bereich}.abschnitte.${a}.titel`)}</h2>
            <p>{t(`${bereich}.abschnitte.${a}.text`, werte)}</p>
          </section>
        ))}
        <p className="feld-hilfe">{t('version', { datum: fassung.toLocaleDateString(i18n.language === 'en' ? 'en-GB' : 'de-AT', { dateStyle: 'long' }) })}</p>
        <a className="link-knopf" href="/">{t('zurueck')}</a>
      </div>
    </Seitenblatt>
  )
}

export const Nutzungsbedingungen = () => <Vertragstext bereich="nutzung" abschnitte={NUTZUNG} />
export const Auftragsverarbeitung = () => <Vertragstext bereich="avv" abschnitte={AVV} />
