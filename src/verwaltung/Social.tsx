import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BILDFORMATE, BILDGROESSE, ladeLogo, ladeSchriften, zeichneBild, type BildFormat } from '../lib/bild'
import { beitrag, hashtags, KANAELE, type Kanal } from '../shared/beitraege'
import { mitQuelle } from '../shared/quellen'
import { AnlassFelder } from './AnlassFelder'
import type { WerbungsInhalt } from './Werbung'

/** Kopieren mit kurzer Rückmeldung; ohne Berechtigung des Browsers bleibt der Text zum Markieren stehen. */
function KopierKnopf({ text }: { text: string }) {
  const { t } = useTranslation('verwaltung')
  const [kopiert, setKopiert] = useState(false)
  const kopiere = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setKopiert(true)
      setTimeout(() => setKopiert(false), 2000)
    } catch { /* Der Text steht sichtbar daneben und lässt sich markieren. */ }
  }
  return <button type="button" className="knopf klein" onClick={kopiere} aria-live="polite">{kopiert ? t('social.kopiert') : t('social.kopieren')}</button>
}

function Bild({ w, format, logo }: { w: WerbungsInhalt; format: BildFormat; logo: HTMLImageElement | null }) {
  const { t } = useTranslation('verwaltung')
  const leinwand = useRef<HTMLCanvasElement>(null)
  const { seite } = w
  const { w: breite, h: hoehe } = BILDGROESSE[format]

  useEffect(() => {
    let aktiv = true
    ladeSchriften().then(() => {
      const ctx = leinwand.current?.getContext('2d')
      if (!aktiv || !ctx) return
      zeichneBild(ctx, format, {
        name: seite.name, ort: seite.ort, titel: w.titelText, text: w.textText, wann: w.wann,
        adresse: w.adresse, farbe: seite.farbe ?? '#2d47a8', logo,
      })
    })
    return () => { aktiv = false }
  }, [format, seite.name, seite.ort, seite.farbe, w.titelText, w.textText, w.wann, w.adresse, logo])

  const datei = `${seite.slug}-${w.anlass}-${format}.png`
  const alsDatei = () => new Promise<File | null>((fertig) => leinwand.current?.toBlob((b) => fertig(b ? new File([b], datei, { type: 'image/png' }) : null), 'image/png'))
  const herunterladen = async () => {
    const f = await alsDatei()
    if (!f) return
    const url = URL.createObjectURL(f)
    const a = document.createElement('a')
    a.href = url
    a.download = datei
    a.click()
    URL.revokeObjectURL(url)
  }
  // Am Handy geht das Bild direkt in die App (Instagram, WhatsApp, …).
  const teilen = async () => {
    const f = await alsDatei()
    if (f && navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] }).catch(() => {})
  }
  const kannTeilen = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([], 'x.png', { type: 'image/png' })] })

  return (
    <figure className={`social-bild social-${format}`}>
      <canvas ref={leinwand} width={breite} height={hoehe} role="img" aria-label={t(`social.formate.${format}`)} />
      <figcaption>{t(`social.formate.${format}`)}</figcaption>
      <div className="social-aktionen">
        <button type="button" className="knopf klein" onClick={herunterladen}>{t('social.herunterladen')}</button>
        {kannTeilen && <button type="button" className="knopf klein leise" onClick={teilen}>{t('social.teilen')}</button>}
      </div>
    </figure>
  )
}

/**
 * Bilder und Texte für Instagram, Facebook, WhatsApp-Kanal und Google. Gepostet wird von Hand in der
 * jeweiligen App; hier entsteht nur, was man dort einfügt. Jeder Link trägt die Quelle seines Kanals
 * (`?q=`), damit die Auswertung zeigt, woher Bestellungen kommen.
 */
export function Social({ w }: { w: WerbungsInhalt }) {
  const { t } = useTranslation('verwaltung')
  const { seite, f } = w
  const [logo, setLogo] = useState<HTMLImageElement | null>(null)
  const [logoGeprueft, setLogoGeprueft] = useState(false)

  useEffect(() => {
    let aktiv = true
    ladeLogo(seite.logoUrl).then((l) => { if (aktiv) { setLogo(l); setLogoGeprueft(true) } })
    return () => { aktiv = false }
  }, [seite.logoUrl])

  const linkFuer = (kanal: Kanal) => mitQuelle(`https://${w.adresse}/`, kanal)
  const tags = hashtags(f('social.inhalt.hashtags'), seite.ort)
  const text = (kanal: Kanal) => beitrag(kanal, {
    titel: w.titelText, text: w.textText, link: linkFuer(kanal), hashtags: tags,
    bioZeile: f('social.inhalt.linkInBio'), bestellZeile: f('social.inhalt.bestellen', { link: linkFuer(kanal) }),
  })

  return (
    <section className="verwaltung-abschnitt erster social-seite">
      <h2>{t('social.titel')}</h2>
      <p className="feld-hilfe">{t('social.text')}</p>
      <AnlassFelder w={w} />
      {w.fehlt && <p className="feld-hilfe">{t('social.erstEintragen')}</p>}

      <h3>{t('social.bilder')}</h3>
      <p className="feld-hilfe">{t('social.bilderText')}</p>
      {seite.logoUrl && logoGeprueft && !logo && <p className="feld-hilfe">{t('social.logoFehlt')}</p>}
      <div className="social-bilder">
        {BILDFORMATE.map((format) => <Bild key={format} w={w} format={format} logo={logo} />)}
      </div>

      <h3>{t('social.texte')}</h3>
      {KANAELE.map((kanal) => {
        const inhalt = text(kanal)
        const link = linkFuer(kanal)
        return (
          <div key={kanal} className="social-kanal">
            <h4>{t(`social.kanal.${kanal}`)}</h4>
            <p className="feld-hilfe">{t(`social.kanalHinweis.${kanal}`)}</p>
            <textarea readOnly rows={kanal === 'whatsapp' ? 5 : 8} value={inhalt} aria-label={t(`social.kanal.${kanal}`)} />
            <div className="social-aktionen">
              <KopierKnopf text={inhalt} />
              {kanal === 'whatsapp' && <a className="knopf klein leise" href={`https://wa.me/?text=${encodeURIComponent(inhalt)}`} target="_blank" rel="noopener noreferrer">{t('social.inWhatsapp')}</a>}
              {kanal === 'facebook' && <a className="knopf klein leise" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`} target="_blank" rel="noopener noreferrer">{t('social.aufFacebook')}</a>}
            </div>
            <p className="feld-hilfe social-link">
              {t(kanal === 'instagram' ? 'social.linkBio' : kanal === 'google' ? 'social.linkKnopf' : 'social.linkQuelle')}{' '}
              <code>{link}</code> <KopierKnopf text={link} />
            </p>
          </div>
        )
      })}
    </section>
  )
}
