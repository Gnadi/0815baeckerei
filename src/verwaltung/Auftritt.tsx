import { useEffect, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Briefmarke } from '../components/Marke'
import { Fehler } from '../components/Fehler'
import { BILD_AUSWAHL } from '../lib/bildLesen'
import { entferneLogo, ladeLogoHoch, logoVorschau, speichereFarbe } from '../services/auftritt'
import { speichereKanaele } from '../services/baeckereien'
import { fehlerCode } from '../services/fehlergrund'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import { useLocale } from '../i18n/useLocale'
import { FARB_MUSTER, kontrast, lesbar, PAPIER } from '../shared/farbe'
import { zahl1 } from '../shared/format'
import { KANAELE_LINKS, pruefeKanalLink, type Kanaele } from '../shared/kanaele'

/** Logo und Akzentfarbe. Sichtbar für Inhaber:innen und wer das Recht „auftritt“ hat. */
export function Auftritt({ b, aendere }: { b: VerwalteteBaeckerei; aendere: (teil: Partial<VerwalteteBaeckerei>) => void }) {
  const { t } = useTranslation('verwaltung')
  const loc = useLocale()
  const [vorschau, setVorschau] = useState<string | null>(null)
  const [farbe, setFarbe] = useState(b.auftritt.farbe ?? '#2d47a8')
  const [kanaele, setKanaele] = useState<Kanaele>(b.kanaele)
  const [fehler, setFehler] = useState<string | null>(null)
  const [meldung, setMeldung] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const [logoLaeuft, setLogoLaeuft] = useState(false)

  useEffect(() => {
    setVorschau(null)
    if (!b.auftritt.logo) return
    let aktiv = true
    logoVorschau(b.auftritt.logo)
      .then((v) => { if (aktiv) setVorschau(v) })
      .catch((f: unknown) => console.warn('Logo-Vorschau nicht geladen', f))
    return () => { aktiv = false }
  }, [b.auftritt.logo])

  const tun = async (f: () => Promise<void>, erfolg: string) => {
    setFehler(null)
    setMeldung(null)
    setLaeuft(true)
    try { await f(); setMeldung(erfolg) } catch (x) {
      const nachricht = (x as Error).message
      setFehler(['zu-gross', 'unlesbar'].includes(nachricht) ? nachricht : fehlerCode(x))
    } finally { setLaeuft(false) }
  }

  const gueltig = FARB_MUSTER.test(farbe)
  const veroeffentlicht = gueltig ? lesbar(farbe) : null
  const dunkler = gueltig && veroeffentlicht !== farbe.toLowerCase()

  return (
    <>
      <section className="verwaltung-abschnitt erster">
        <h2>{t('auftritt.logo')}</h2>
        <p className="feld-hilfe">{t('auftritt.logoHilfe')}</p>
        <div className="logo-zeile">
          <Briefmarke className="logo-vorschau" bild={vorschau} />
          <div className="knopf-reihe">
            <label className={`knopf ${laeuft ? 'gesperrt' : ''}`}>
              {b.auftritt.logo ? t('auftritt.ersetzen') : t('auftritt.hochladen')}
              <input
                type="file"
                accept={BILD_AUSWAHL}
                className="unsichtbar"
                disabled={laeuft}
                onChange={(e) => {
                  const datei = e.target.files?.[0]
                  e.target.value = ''
                  if (!datei) return
                  setLogoLaeuft(true)
                  void tun(async () => { aendere({ auftritt: await ladeLogoHoch(b.id, datei, b.auftritt) }) }, t('gespeichert'))
                    .finally(() => setLogoLaeuft(false))
                }}
              />
            </label>
            {b.auftritt.logo && (
              <button type="button" className="link-knopf gefahr" disabled={laeuft}
                onClick={() => { if (window.confirm(t('auftritt.entfernenFrage'))) tun(async () => { aendere({ auftritt: await entferneLogo(b.id, b.auftritt) }) }, t('gespeichert')) }}>
                {t('auftritt.entfernen')}
              </button>
            )}
          </div>
        </div>
        {/* Ein Logo ist klein, aber bei HEIC vom iPhone dauert schon das Lesen ein paar Sekunden. */}
        {logoLaeuft && (
          <p className="hochladen" role="status"><progress aria-label={t('auftritt.laedtHoch')} /> {t('auftritt.laedtHoch')}</p>
        )}
      </section>

      <section className="verwaltung-abschnitt">
        <h2>{t('auftritt.farbe')}</h2>
        <p className="feld-hilfe">{t('auftritt.farbeHilfe')}</p>
        <div className="farb-zeile">
          <input type="color" aria-label={t('auftritt.farbe')} value={gueltig ? farbe : '#2d47a8'} onChange={(e) => setFarbe(e.target.value)} />
          <label className="feld">
            <span>{t('auftritt.hex')}</span>
            <input value={farbe} maxLength={7} onChange={(e) => setFarbe(e.target.value.trim())} spellCheck={false} />
          </label>
          {veroeffentlicht && (
            <div className="farb-probe" style={{ '--akzent': veroeffentlicht } as CSSProperties}>
              <span className="knopf">{t('auftritt.probeKnopf')}</span>
              <span className="farb-probe-text">{t('auftritt.probeText')}</span>
            </div>
          )}
        </div>
        {!gueltig && <p className="fehlermeldung">{t('auftritt.ungueltig')}</p>}
        {dunkler && <p className="feld-hilfe">{t('auftritt.dunkler', { farbe: veroeffentlicht, kontrast: zahl1(kontrast(farbe, PAPIER), loc) })}</p>}
        <div className="knopf-reihe">
          <button type="button" className="knopf" disabled={laeuft || !gueltig}
            onClick={() => tun(async () => { aendere({ auftritt: await speichereFarbe(b.id, farbe.toLowerCase(), b.auftritt) }) }, t('gespeichert'))}>
            {t('stammdaten.speichern')}
          </button>
          {b.auftritt.farbe && (
            <button type="button" className="link-knopf" disabled={laeuft}
              onClick={() => tun(async () => { aendere({ auftritt: await speichereFarbe(b.id, null, b.auftritt) }) }, t('gespeichert'))}>
              {t('auftritt.zuruecksetzen')}
            </button>
          )}
        </div>
      </section>
      <section className="verwaltung-abschnitt">
        <h2>{t('auftritt.kanaele.titel')}</h2>
        <p className="feld-hilfe">{t('auftritt.kanaele.hilfe')}</p>
        {KANAELE_LINKS.map((k) => {
          const falsch = pruefeKanalLink(k, kanaele[k]) === null
          const hinweis = (k === 'whatsapp' || k === 'google') ? t(`auftritt.kanaele.hinweis.${k}`) : null
          return (
            <label key={k} className="feld">
              <span>{t(`auftritt.kanaele.${k}`)}</span>
              <input
                type="url" inputMode="url" autoComplete="off" spellCheck={false} maxLength={200}
                value={kanaele[k]} placeholder={t(`auftritt.kanaele.platzhalter.${k}`)} aria-invalid={falsch}
                onChange={(e) => setKanaele({ ...kanaele, [k]: e.target.value })}
              />
              {falsch && <small className="fehlermeldung">{t('auftritt.kanaele.ungueltig', { kanal: t(`auftritt.kanaele.${k}`) })}</small>}
              {hinweis && !falsch && <small className="feld-hilfe">{hinweis}</small>}
            </label>
          )
        })}
        <div className="knopf-reihe">
          <button type="button" className="knopf" disabled={laeuft || KANAELE_LINKS.some((k) => pruefeKanalLink(k, kanaele[k]) === null) || KANAELE_LINKS.every((k) => kanaele[k].trim() === b.kanaele[k])}
            onClick={() => tun(async () => { const neu = await speichereKanaele(b.id, kanaele); setKanaele(neu); aendere({ kanaele: neu }) }, t('gespeichert'))}>
            {t('stammdaten.speichern')}
          </button>
        </div>
      </section>
      {fehler && (['zu-gross', 'unlesbar'].includes(fehler)
        ? <p className="fehlermeldung" role="alert">{t(`auftritt.fehler.${fehler}`)}</p>
        : <Fehler code={fehler} />)}
      {meldung && <p className="erfolg" role="status">{meldung}</p>}
    </>
  )
}
