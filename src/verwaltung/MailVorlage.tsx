import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ANLAESSE } from '../shared/anlaesse'
import { gemeindeText, impressumZeilen, mailtoLink, mailVorlage } from '../shared/mailvorlage'
import { mitQuelle } from '../shared/quellen'
import { AnlassFelder } from './AnlassFelder'
import { KopierKnopf } from './KopierKnopf'
import type { WerbungsInhalt } from './Werbung'

/**
 * Ein Text, den man bearbeiten kann, solange der Vorschlag derselbe bleibt. Ändert sich der Vorschlag
 * (anderer Anlass), gilt wieder er – eine alte Bearbeitung passt dann nicht mehr.
 */
function useBearbeitbar(vorschlag: string): [string, (s: string) => void] {
  const [bearbeitet, setBearbeitet] = useState<{ von: string; text: string } | null>(null)
  return [bearbeitet?.von === vorschlag ? bearbeitet.text : vorschlag, (text) => setBearbeitet({ von: vorschlag, text })]
}

/**
 * E-Mail-Vorlagen zum Kopieren. Semmelpost verschickt keine Werbung und speichert keine Empfänger:
 * Die Bäckerei schreibt aus ihrem eigenen Mailprogramm, an Personen, die zugestimmt haben.
 */
export function MailVorlage({ w }: { w: WerbungsInhalt }) {
  const { t } = useTranslation('verwaltung')
  const { seite, f } = w
  const impressum = impressumZeilen(seite.kontakt, seite.name)

  const mail = mailVorlage({
    werbung: f('vorlage.inhalt.werbung'), anrede: f('vorlage.inhalt.anrede'), titel: w.titelText, text: w.textText,
    bestellen: f('vorlage.inhalt.bestellen', { link: mitQuelle(`https://${w.adresse}/`, 'mail') }),
    gruss: f('vorlage.inhalt.gruss'), unterschrift: seite.unterschrift || seite.name, abmelden: f('vorlage.inhalt.abmelden'), impressum,
  })
  const [betreff, setBetreff] = useBearbeitbar(mail.betreff)
  const [text, setText] = useBearbeitbar(mail.text)

  const gemeindeLink = mitQuelle(`https://${w.adresse}/`, 'gemeinde')
  const gemeinde = gemeindeText({
    zeilen: f('vorlage.inhalt.gemeinde', { name: seite.name, ort: seite.ort || '…', titel: w.titelText, text: w.textText }),
    link: gemeindeLink, impressum,
  })
  const [gemeindeBearbeitet, setGemeinde] = useBearbeitbar(gemeinde)

  return (
    <section className="verwaltung-abschnitt erster social-seite">
      <h2>{t('vorlage.titel')}</h2>
      <p className="feld-hilfe">{t('vorlage.text')}</p>

      <div className="vorlage-regeln" role="note">
        <h3>{t('vorlage.regelnTitel')}</h3>
        <ul>{(['einwilligung', 'bestellungen', 'betreff', 'abmeldung', 'bcc'] as const).map((r) => <li key={r}>{t(`vorlage.regeln.${r}`)}</li>)}</ul>
        <p className="feld-hilfe">
          {t('vorlage.kein')}{' '}
          <a href="https://www.wko.at/service/wirtschaftsrecht-gewerberecht/E-Mail-Fax-Telefonwerbung-Telekommunikationsgesetz-Detail.html" target="_blank" rel="noopener noreferrer">{t('vorlage.wko')}</a>
        </p>
      </div>

      <AnlassFelder w={w} anlaesse={ANLAESSE} />

      <h3>{t('vorlage.mailTitel')}</h3>
      <label className="feld">
        <span>{t('vorlage.betreff')}</span>
        <input maxLength={150} value={betreff} onChange={(ev) => setBetreff(ev.target.value)} />
      </label>
      <label className="feld">
        <span>{t('vorlage.nachricht')}</span>
        <textarea rows={14} value={text} onChange={(ev) => setText(ev.target.value)} />
      </label>
      <div className="social-aktionen">
        <KopierKnopf text={text} beschriftung={t('vorlage.kopierenText')} />
        <KopierKnopf text={betreff} beschriftung={t('vorlage.kopierenBetreff')} />
        <a className="knopf klein leise" href={mailtoLink(betreff, text)}>{t('vorlage.imProgramm')}</a>
      </div>
      <p className="feld-hilfe">{t('vorlage.hinweisBcc')}</p>

      <h3>{t('vorlage.gemeindeTitel')}</h3>
      <p className="feld-hilfe">{t('vorlage.gemeindeText')}</p>
      <textarea className="vorlage-gemeinde" rows={8} value={gemeindeBearbeitet} onChange={(ev) => setGemeinde(ev.target.value)} aria-label={t('vorlage.gemeindeTitel')} />
      <div className="social-aktionen"><KopierKnopf text={gemeindeBearbeitet} /></div>
    </section>
  )
}
