import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BILDFORMATE, BILDGROESSE, ladeSchriften, zeichneBeitrag, type BildFormat, type Marke, type Mittel } from '../lib/bild'
import { FARBEN_PAPIER, gebaeckSvg, svgBild, type GebaeckFarben } from '../lib/gebaeckSvg'
import { BEITRAEGE, beitrag, EINGABE_ZU, liefertageDerWoche, type Beitrag, type BeitragsArt, type BeitragsEingabe } from '../shared/beitraege'
import { wochentag } from '../shared/format'
import { FORMEN, type GebaeckForm } from '../shared/typen'
import { Haken } from '../components/Kreis'
import type { WerbungsInhalt } from './Werbung'

/** Gebäck hell auf der Farbfläche: Linien in Creme, Flächen nur angedeutet. */
const FARBEN_HELL: GebaeckFarben = {
  linie: '#fbf5e9', kruste: 'rgba(255,255,255,.28)', krusteHell: 'rgba(255,255,255,.2)', punkt: '#fbf5e9', ribisel: 'rgba(255,255,255,.32)',
}

/** Schriften und Gebäck einmal laden; bis dahin zeichnet nichts, sonst stünde kurz die Ersatzschrift da. */
function useZeichenMittel() {
  const [gebaeck, setGebaeck] = useState<Map<string, HTMLImageElement> | null>(null)
  useEffect(() => {
    let aktiv = true
    const laden = FORMEN.flatMap((form) => [false, true].map(async (hell) =>
      [`${form}-${hell}`, await svgBild(gebaeckSvg(form, hell ? FARBEN_HELL : FARBEN_PAPIER))] as const))
    Promise.all([ladeSchriften(), Promise.all(laden)])
      .then(([, bilder]) => { if (aktiv) setGebaeck(new Map(bilder)) })
      .catch((f: unknown) => { console.error('Bilder für Beiträge nicht geladen', f); if (aktiv) setGebaeck(new Map()) })
    return () => { aktiv = false }
  }, [])
  return gebaeck
}

/** Die Vorschau ist kleiner gezeichnet; heruntergeladen wird in voller Größe. */
const VORSCHAU = 0.4

function Karte({ b, format, marke, mittel, datei, titel, children }: {
  b: Beitrag; format: BildFormat; marke: Marke; mittel: Mittel; datei: string; titel: string; children?: React.ReactNode
}) {
  const { t } = useTranslation('verwaltung')
  const leinwand = useRef<HTMLCanvasElement>(null)
  const { w, h } = BILDGROESSE[format]

  useEffect(() => {
    const ctx = leinwand.current?.getContext('2d')
    if (ctx) zeichneBeitrag(ctx, format, b, marke, mittel, VORSCHAU)
  }, [b, format, marke, mittel])

  const alsDatei = () => new Promise<File | null>((fertig) => {
    const voll = document.createElement('canvas')
    voll.width = w
    voll.height = h
    const ctx = voll.getContext('2d')
    if (!ctx) return fertig(null)
    zeichneBeitrag(ctx, format, b, marke, mittel)
    voll.toBlob((blob) => fertig(blob ? new File([blob], datei, { type: 'image/png' }) : null), 'image/png')
  })
  const herunterladen = async () => {
    const f = await alsDatei()
    if (!f) return
    const url = URL.createObjectURL(f)
    const a = document.createElement('a')
    a.href = url
    a.download = datei
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  // Am Handy geht das Bild direkt in die App (Instagram, WhatsApp, …).
  const teilen = async () => {
    const f = await alsDatei()
    if (f && navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] }).catch(() => {})
  }
  const kannTeilen = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function'
    && navigator.canShare({ files: [new File([], 'x.png', { type: 'image/png' })] })
  const gesperrt = b.fehlt !== null

  return (
    <li className={`beitrag-karte beitrag-${format}`} id={`beitrag-${b.art}`}>
      <h3>{titel}</h3>
      <canvas ref={leinwand} width={Math.round(w * VORSCHAU)} height={Math.round(h * VORSCHAU)} role="img"
        aria-label={[b.kicker, b.titel, ...b.fakten, marke.adresse].filter(Boolean).join('. ')} className={gesperrt ? 'gesperrt' : ''} />
      {children}
      {b.fehlt === 'urlaub' && <p className="fehlermeldung">{t('flyer.eingabe.urlaubLeer')}</p>}
      {b.fehlt === 'produkt' && <p className="fehlermeldung">{t('flyer.eingabe.produktLeer')}</p>}
      <div className="social-aktionen">
        <button type="button" className="knopf klein" disabled={gesperrt} onClick={herunterladen}>{t('social.herunterladen')}</button>
        {kannTeilen && <button type="button" className="knopf klein leise" disabled={gesperrt} onClick={teilen}>{t('social.teilen')}</button>}
      </div>
    </li>
  )
}

/**
 * Fertige Beiträge für Instagram, Facebook und WhatsApp: pro Anlass ein Bild zum Herunterladen oder
 * Teilen. Begleittexte gibt es bewusst nicht – das Bild trägt die Botschaft und die Adresse, die sich
 * die Kundschaft merken soll. Ein eigenes Foto bleibt im Browser und wird nirgends gespeichert.
 */
export function Social({ w }: { w: WerbungsInhalt }) {
  const { t } = useTranslation('verwaltung')
  const { seite, f, loc } = w
  const [format, setFormat] = useState<BildFormat>('feed')
  const [eingabe, setEingabe] = useState<BeitragsEingabe>({})
  const [foto, setFoto] = useState<{ url: string; bild: HTMLImageElement } | null>(null)
  const [mitFoto, setMitFoto] = useState<Set<BeitragsArt>>(new Set(['allgemein', 'neu', 'abo']))
  const gebaeck = useZeichenMittel()

  const marke = useMemo<Marke>(() => ({ name: seite.name, adresse: w.adresse, farbe: seite.farbe ?? '#2d47a8' }), [seite.name, seite.farbe, w.adresse])
  const mittel = useMemo<{ ohne: Mittel; mit: Mittel } | null>(() => {
    if (!gebaeck) return null
    const ohne: Mittel = { gebaeck: (form: GebaeckForm, hell: boolean) => gebaeck.get(`${form}-${hell}`) }
    return { ohne, mit: { ...ohne, foto: foto?.bild ?? null } }
  }, [gebaeck, foto])
  const beitraege = useMemo(() => BEITRAEGE.map((art) => beitrag(art, { seite, eingabe, loc, wann: w.wann, schluss: w.schluss }, (s, werte) => f(s, werte ?? {}))),
    [seite, eingabe, loc, w.wann, w.schluss, f])

  // Aus dem Kalender kommend: zum passenden Beitrag springen.
  useEffect(() => {
    if (w.anlass !== 'allgemein') document.getElementById(`beitrag-${w.anlass}`)?.scrollIntoView({ block: 'center' })
  }, [w.anlass])
  useEffect(() => () => { if (foto) URL.revokeObjectURL(foto.url) }, [foto])

  const waehleFoto = (datei: File | undefined) => {
    if (!datei) return
    const url = URL.createObjectURL(datei)
    const bild = new Image()
    bild.onload = () => setFoto({ url, bild })
    bild.onerror = () => URL.revokeObjectURL(url)
    bild.src = url
  }
  const schalteFoto = (art: BeitragsArt) => setMitFoto((s) => { const n = new Set(s); if (n.has(art)) n.delete(art); else n.add(art); return n })

  const zusatz = (art: BeitragsArt, b: Beitrag) => {
    const feld = EINGABE_ZU[art]
    if (feld === 'produkt' && seite.produkte.length > 0) {
      return (
        <label className="feld">
          <span>{t('flyer.eingabe.produkt')}</span>
          <select value={b.titel} onChange={(ev) => setEingabe({ ...eingabe, produkt: ev.target.value })}>
            {seite.produkte.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
          </select>
        </label>
      )
    }
    if (feld === 'ort') {
      return (
        <label className="feld">
          <span>{t('flyer.eingabe.ort')}</span>
          <input maxLength={40} value={eingabe.ort ?? ''} placeholder={seite.einstellungen.liefergebiet.plz.at(-1) ?? ''}
            onChange={(ev) => setEingabe({ ...eingabe, ort: ev.target.value })} />
        </label>
      )
    }
    if (feld === 'tag') {
      const tage = liefertageDerWoche(seite.einstellungen.liefertage)
      return (
        <label className="feld">
          <span>{t('social.welcherTag')}</span>
          <select value={eingabe.tag ?? tage.at(-1) ?? 0} onChange={(ev) => setEingabe({ ...eingabe, tag: Number(ev.target.value) })}>
            {tage.map((x) => <option key={x} value={x}>{wochentag(new Date(2026, 10, 1 + x), loc)}</option>)}
          </select>
        </label>
      )
    }
    return null
  }

  return (
    <section className="verwaltung-abschnitt erster social-seite">
      <h2>{t('social.titel')}</h2>
      <p className="feld-hilfe">{t('social.text')}</p>

      <div className="social-werkzeug">
        <nav className="chips" aria-label={t('social.format')}>
          {BILDFORMATE.map((x) => (
            <button key={x} type="button" className={format === x ? 'aktiv' : ''} aria-pressed={format === x} onClick={() => setFormat(x)}>{t(`social.formate.${x}`)}</button>
          ))}
        </nav>
        <div className="social-foto">
          {foto ? (
            <>
              <img src={foto.url} alt="" />
              <button type="button" className="knopf klein leise" onClick={() => setFoto(null)}>{t('social.foto.entfernen')}</button>
            </>
          ) : (
            <label className="knopf klein leise">
              {t('social.foto.waehlen')}
              <input type="file" accept="image/*" className="unsichtbar" onChange={(ev) => { waehleFoto(ev.target.files?.[0]); ev.target.value = '' }} />
            </label>
          )}
          <p className="feld-hilfe">{t('social.foto.text')}</p>
        </div>
      </div>

      {!mittel ? <p className="hand kuli">…</p> : (
        <ul className={`beitrag-liste beitrag-liste-${format}`}>
          {beitraege.map((b) => (
            <Karte key={b.art} b={b} format={format} marke={marke} mittel={foto && mitFoto.has(b.art) ? mittel.mit : mittel.ohne}
              datei={`${seite.slug}-${b.art}-${format}.png`} titel={t(`social.beitrag.${b.art}.name`)}>
              {zusatz(b.art, b)}
              {foto && (
                <label className="ankreuzen">
                  <input type="checkbox" checked={mitFoto.has(b.art)} onChange={() => schalteFoto(b.art)} />
                  <Haken an={mitFoto.has(b.art)} />
                  <span>{t('social.foto.mit')}</span>
                </label>
              )}
            </Karte>
          ))}
        </ul>
      )}
    </section>
  )
}
