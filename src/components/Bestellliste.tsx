import { AnimatePresence, m } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { useLocale } from '../i18n/useLocale'
import { euro } from '../shared/format'
import type { Produkt, Warenkorb } from '../shared/typen'
import { Gebaeck } from './Gebaeck'
import { Stempel } from './Stempel'

interface Props {
  /** Sprache der Bäckerei: Produktnamen werden nicht übersetzt und sollen richtig vorgelesen werden. */
  sprache?: 'de' | 'en'
  produkte: Produkt[]
  korb: Warenkorb
  /** Für den gewählten Liefertag schon vergebene Stück pro Produkt. */
  vergeben: Record<string, number>
  setzeMenge: (id: string, menge: number) => void
}

/** Öffnet die Frage „Allergene“ unten auf dem Zettel, zu der der Link springt. */
function zeigeAllergene() {
  const frage = document.getElementById('allergene')
  if (frage instanceof HTMLDetailsElement) frage.open = true
}

export function Bestellliste({ sprache, produkte, korb, vergeben, setzeMenge }: Props) {
  const { t } = useTranslation('shop')
  const { t: tc } = useTranslation('common')
  const loc = useLocale()
  return (
    <ol className="liste">
      {produkte.map((p) => {
        const menge = korb[p.id] ?? 0
        const rest = Math.max(0, p.kontingent - (vergeben[p.id] ?? 0))
        const aus = rest <= 0
        const allergene = p.allergene.map((a) => `${a} ${tc(`allergene.${a}`)}`).join(', ')
        return (
          <li key={p.id} className={`zeile ${aus ? 'aus' : ''} ${menge > 0 ? 'gewaehlt' : ''}`}>
            <Gebaeck form={p.form} className="zeile-bild" />
            <div className="zeile-text">
              <span className="zeile-name" lang={sprache}>{p.name}</span>
              <span className="zeile-notiz">
                <span lang={sprache}>{p.notiz}</span>
                {p.allergene.length > 0 && (
                  // Ein Tooltip erscheint am Handy nie, und `abbr title` liest nicht jeder Screenreader vor: Die Namen
                  // stehen unsichtbar daneben, und die Buchstaben führen zur Liste der Allergene unten auf dem Zettel.
                  <>
                    {' '}
                    <a className="zeile-allergene" href="#allergene" onClick={zeigeAllergene} title={t('liste.allergene', { liste: allergene })}>
                      <span aria-hidden>{p.allergene.join(' ')}</span>
                      <span className="unsichtbar">{t('liste.allergene', { liste: allergene })}</span>
                    </a>
                  </>
                )}
              </span>
              <span className="zeile-rest">
                <span className="rest-preis">{euro(p.preis, loc)} · </span>
                {aus ? t('liste.aus') : rest <= 10 ? t('liste.nurNoch', { count: rest }) : t('liste.noch', { count: rest })}
              </span>
            </div>
            <span className="zeile-preis">{euro(p.preis, loc)}</span>
            {aus ? (
              <div className="zeile-aus">
                <Stempel drehung={-10} verzoegerung={0}>{t('liste.stempel')}</Stempel>
              </div>
            ) : (
              // `aria-disabled` statt `disabled`: Ein deaktivierter Knopf verliert den Fokus, und wer mit Tastatur
              // oder Screenreader auf 0 zählt, landete sonst wieder ganz oben auf der Seite.
              <div className="zaehler" role="group" aria-label={t('liste.anzahl', { name: p.name })}>
                <button type="button" onClick={() => { if (menge > 0) setzeMenge(p.id, menge - 1) }} aria-disabled={menge === 0} aria-label={t('liste.weniger', { name: p.name })}>−</button>
                <span className="zaehler-feld">
                  <AnimatePresence mode="popLayout" initial={false}>
                    {menge > 0 && (
                      <m.span
                        key={menge}
                        className="hand kuli"
                        initial={{ opacity: 0, y: -8, rotate: -12, scale: 1.4 }}
                        animate={{ opacity: 1, y: 0, rotate: -4, scale: 1 }}
                        exit={{ opacity: 0, y: 8 }}
                        transition={{ type: 'spring', stiffness: 500, damping: 22 }}
                      >
                        {menge}
                      </m.span>
                    )}
                  </AnimatePresence>
                </span>
                <button type="button" onClick={() => { if (menge < rest) setzeMenge(p.id, menge + 1) }} aria-disabled={menge >= rest} aria-label={t('liste.mehr', { name: p.name })}>+</button>
                <span className="unsichtbar" aria-live="polite">{t('liste.imKorb', { count: menge, name: p.name })}</span>
              </div>
            )}
            {aus && <m.span className="durchgestrichen" initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ duration: 0.5, delay: 0.3 }} aria-hidden />}
          </li>
        )
      })}
    </ol>
  )
}
