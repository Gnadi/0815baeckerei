import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { BETREIBER, betreiberVollstaendig } from '../config/betreiber'
import { Seitenblatt } from '../konto/Seitenblatt'
import { LOESCHFRISTEN } from '../shared/fristen'

// Impressum und Datenschutzerklärung von Semmelpost selbst. Die Bäckereien haben ihr eigenes
// Impressum (src/shop/ImpressumSeite.tsx); die Datenschutzerklärung gilt für alle Zettel und
// liegt deshalb auch unter jeder Bäckerei-Adresse (/datenschutz).

/** Wann der Text zuletzt geändert wurde – bei jeder inhaltlichen Änderung anpassen. */
const STAND = new Date(2026, 10, 29)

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
