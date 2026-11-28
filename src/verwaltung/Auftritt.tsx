import { useEffect, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Briefmarke } from '../components/Marke'
import { Fehler } from '../konto/Fehler'
import { entferneLogo, ERLAUBT, ladeLogoHoch, logoVorschau, speichereFarbe } from '../services/auftritt'
import { fehlerCode } from '../services/konto'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import { FARB_MUSTER, kontrast, lesbar, PAPIER } from '../shared/farbe'

/** Logo und Akzentfarbe. Sichtbar für Inhaber:innen und wer das Recht „auftritt“ hat. */
export function Auftritt({ b, aendere }: { b: VerwalteteBaeckerei; aendere: (teil: Partial<VerwalteteBaeckerei>) => void }) {
  const { t } = useTranslation('verwaltung')
  const [vorschau, setVorschau] = useState<string | null>(null)
  const [farbe, setFarbe] = useState(b.auftritt.farbe ?? '#2d47a8')
  const [fehler, setFehler] = useState<string | null>(null)
  const [meldung, setMeldung] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)

  useEffect(() => {
    setVorschau(null)
    if (b.auftritt.logo) logoVorschau(b.auftritt.logo).then(setVorschau).catch(() => setVorschau(null))
  }, [b.auftritt.logo])

  const tun = async (f: () => Promise<void>, erfolg: string) => {
    setFehler(null)
    setMeldung(null)
    setLaeuft(true)
    try { await f(); setMeldung(erfolg) } catch (x) {
      const nachricht = (x as Error).message
      setFehler(['typ', 'zu-gross', 'unlesbar'].includes(nachricht) ? nachricht : fehlerCode(x))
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
                accept={ERLAUBT.join(',')}
                className="unsichtbar"
                disabled={laeuft}
                onChange={(e) => {
                  const datei = e.target.files?.[0]
                  e.target.value = ''
                  if (datei) tun(async () => { const pfad = await ladeLogoHoch(b.id, datei, b.auftritt); aendere({ auftritt: { ...b.auftritt, logo: pfad } }) }, t('gespeichert'))
                }}
              />
            </label>
            {b.auftritt.logo && (
              <button type="button" className="link-knopf gefahr" disabled={laeuft}
                onClick={() => tun(async () => { await entferneLogo(b.id, b.auftritt); aendere({ auftritt: { ...b.auftritt, logo: null } }) }, t('gespeichert'))}>
                {t('auftritt.entfernen')}
              </button>
            )}
          </div>
        </div>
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
        {dunkler && <p className="feld-hilfe">{t('auftritt.dunkler', { farbe: veroeffentlicht, kontrast: kontrast(farbe, PAPIER).toFixed(1) })}</p>}
        <div className="knopf-reihe">
          <button type="button" className="knopf" disabled={laeuft || !gueltig}
            onClick={() => tun(async () => { await speichereFarbe(b.id, farbe.toLowerCase(), b.auftritt.logo); aendere({ auftritt: { ...b.auftritt, farbe: farbe.toLowerCase() } }) }, t('gespeichert'))}>
            {t('stammdaten.speichern')}
          </button>
          {b.auftritt.farbe && (
            <button type="button" className="link-knopf" disabled={laeuft}
              onClick={() => tun(async () => { await speichereFarbe(b.id, null, b.auftritt.logo); aendere({ auftritt: { ...b.auftritt, farbe: null } }) }, t('gespeichert'))}>
              {t('auftritt.zuruecksetzen')}
            </button>
          )}
        </div>
      </section>
      {fehler && (['typ', 'zu-gross', 'unlesbar'].includes(fehler)
        ? <p className="fehlermeldung" role="alert">{t(`auftritt.fehler.${fehler}`)}</p>
        : <Fehler code={fehler} />)}
      {meldung && <p className="erfolg" role="status">{meldung}</p>}
    </>
  )
}
