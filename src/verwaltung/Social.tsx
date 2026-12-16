import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { BILDFORMATE, BILDGROESSE, ladeSchriften, zeichneBeitrag, type BildFormat, type Marke, type Mittel } from '../lib/bild'
import { FARBEN_PAPIER, gebaeckSvg, svgBild, type GebaeckFarben } from '../lib/gebaeckSvg'
import { BEITRAEGE, beitrag, EINGABE_ZU, FEST_FORMEN, liefertageDerWoche, saisonBeitrag, type Beitrag, type BeitragsArt, type BeitragsEingabe, type BildForm } from '../shared/beitraege'
import { FARB_MUSTER, lesbar } from '../shared/farbe'
import { wochentag } from '../shared/format'
import { FORMEN } from '../shared/typen'
import { SAISON, werbekalender } from '../shared/werbekalender'
import { wandzeit } from '../shared/zeit'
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
    const laden = [...FORMEN, ...FEST_FORMEN].flatMap((form) => [false, true].map(async (hell) =>
      [`${form}-${hell}`, await svgBild(gebaeckSvg(form, hell ? FARBEN_HELL : FARBEN_PAPIER))] as const))
    Promise.all([ladeSchriften(), Promise.all(laden)])
      .then(([, bilder]) => { if (aktiv) setGebaeck(new Map(bilder)) })
      .catch((f: unknown) => { console.error('Bilder für Beiträge nicht geladen', f); if (aktiv) setGebaeck(new Map()) })
    return () => { aktiv = false }
  }, [])
  return gebaeck
}

/**
 * Das Logo der Bäckerei fürs Canvas. Es liegt in Storage auf einer anderen Adresse: Lesen darf das
 * Canvas es nur, wenn der Bucket CORS erlaubt (storage-cors.json). Ohne Freigabe schlägt das Laden
 * fehl, und die Beiträge tragen den Namen als Schriftzug wie bisher.
 */
function useLogo(url: string | null) {
  const [logo, setLogo] = useState<HTMLImageElement | null>(null)
  useEffect(() => {
    setLogo(null)
    if (!url) return
    let aktiv = true
    const bild = new Image()
    bild.crossOrigin = 'anonymous'
    bild.onload = () => { if (aktiv) setLogo(bild) }
    bild.onerror = () => console.warn('Logo für Beiträge nicht lesbar (CORS am Storage-Bucket?)')
    bild.src = url
    return () => { aktiv = false }
  }, [url])
  return logo
}

/** Ohne eigene Farbe gilt auf dem Zettel Tusche – die Beiträge sehen dann genauso aus. */
const TUSCHE = '#24211d'
/** Weitere Vorschläge, die zu einer Bäckerei passen; alle dunkel genug für weiße Schrift. */
const VORSCHLAEGE = ['#24211d', '#7a4a24', '#9e2a3f', '#2f6b4f', '#2d47a8', '#6b4a8a']

/** Die Vorschau ist kleiner gezeichnet; heruntergeladen wird in voller Größe. */
const VORSCHAU = 0.4

function Karte({ b, format, marke, mittel, datei, titel, children }: {
  b: Beitrag; format: BildFormat; marke: Marke; mittel: Mittel; datei: string; titel: string; children?: ReactNode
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
    <li className={`beitrag-karte beitrag-${format}`} id={`beitrag-${b.id}`}>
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
export function Social({ w, ziel }: { w: WerbungsInhalt; ziel?: string | null }) {
  const { t } = useTranslation('verwaltung')
  const { seite, f, loc } = w
  const [format, setFormat] = useState<BildFormat>('feed')
  const [eingabe, setEingabe] = useState<BeitragsEingabe>({})
  // Jeder Beitrag kann sein eigenes Foto haben – wie bei echten Bäckerei-Accounts, wo nicht jedes Bild gleich ist.
  const [fotos, setFotos] = useState<Record<string, { url: string; bild: HTMLImageElement }>>({})
  // Vorgeschlagen ist immer die Farbe der Bäckerei; eine andere gilt nur hier und wird nicht gespeichert.
  const eigene = seite.farbe ?? TUSCHE
  const [farbe, setFarbe] = useState<string | null>(null)
  const gebaeck = useZeichenMittel()
  const logo = useLogo(seite.symbolUrl ?? seite.logoUrl)

  const marke = useMemo<Marke>(() => ({ name: seite.name, adresse: w.adresse, farbe: lesbar(farbe ?? eigene) ?? eigene }), [seite.name, farbe, eigene, w.adresse])
  const mittel = useMemo<Mittel | null>(() => {
    if (!gebaeck) return null
    return { gebaeck: (form: BildForm, hell: boolean) => gebaeck.get(`${form}-${hell}`), logo }
  }, [gebaeck, logo])
  // Pro Beitrag ein eigenes Objekt nur, wenn er ein Foto hat; sonst zeichnet die Karte nicht unnötig neu.
  const mittelMit = useMemo(() => {
    const m: Record<string, Mittel> = {}
    if (mittel) for (const [id, f] of Object.entries(fotos)) m[id] = { ...mittel, foto: f.bild }
    return m
  }, [mittel, fotos])
  const kontext = { seite, eingabe, loc, wann: w.wann, schluss: w.schluss }
  const uebersetze = (s: string, werte?: Record<string, string | number>) => f(s, werte ?? {})
  const beitraege = BEITRAEGE.map((art) => beitrag(art, kontext, uebersetze))
  // Feste der nächsten zehn Wochen, wie im Kalender; dazu eine Karte, auf der man jedes andere wählt.
  const kommende = [...new Set(werbekalender(wandzeit(new Date()), seite.einstellungen, 10).filter((x) => x.art !== 'urlaub').map((x) => x.schluessel))]
  const [andere, setAndere] = useState<string>(() => (ziel && SAISON.includes(ziel) && !kommende.includes(ziel) ? ziel : SAISON.find((s) => !kommende.includes(s)) ?? SAISON[0]))
  const saison = [...kommende, ...(kommende.includes(andere) ? [] : [andere])].map((s) => saisonBeitrag(s, kontext, uebersetze))

  // Aus dem Kalender kommend: zum passenden Beitrag springen.
  useEffect(() => {
    const id = ziel ?? (w.anlass !== 'allgemein' ? w.anlass : null)
    if (id) document.getElementById(`beitrag-${id}`)?.scrollIntoView({ block: 'center' })
  }, [ziel, w.anlass])
  // Beim Verlassen der Seite die Fotos wieder freigeben.
  const offen = useRef(fotos)
  useEffect(() => { offen.current = fotos }, [fotos])
  useEffect(() => () => { for (const f of Object.values(offen.current)) URL.revokeObjectURL(f.url) }, [])

  const waehleFoto = (id: string, datei: File | undefined) => {
    if (!datei) return
    const url = URL.createObjectURL(datei)
    const bild = new Image()
    bild.onload = () => setFotos((alt) => {
      if (alt[id]) URL.revokeObjectURL(alt[id].url)
      return { ...alt, [id]: { url, bild } }
    })
    bild.onerror = () => URL.revokeObjectURL(url)
    bild.src = url
  }
  const entferneFoto = (id: string) => setFotos((alt) => {
    const neu = { ...alt }
    if (neu[id]) URL.revokeObjectURL(neu[id].url)
    delete neu[id]
    return neu
  })

  const zusatz = (b: Beitrag) => {
    if (b.art === 'saison') {
      if (kommende.includes(b.id)) return null
      return (
        <label className="feld">
          <span>{t('social.saisonSeite.andere')}</span>
          <select value={andere} onChange={(ev) => setAndere(ev.target.value)}>
            {SAISON.map((s) => <option key={s} value={s}>{t(`kalender.ereignisse.${s}.name`)}</option>)}
          </select>
        </label>
      )
    }
    const feld = EINGABE_ZU[b.art as BeitragsArt]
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

  const karte = (b: Beitrag) => mittel && (
    <Karte key={b.id} b={b} format={format} marke={marke} mittel={mittelMit[b.id] ?? mittel}
      datei={`${seite.slug}-${b.id}-${format}.png`}
      titel={b.art === 'saison' ? t(`kalender.ereignisse.${b.id}.name`) : t(`social.beitrag.${b.art}.name`)}>
      {zusatz(b)}
      {fotos[b.id] ? (
        <button type="button" className="knopf klein leise" onClick={() => entferneFoto(b.id)}>{t('social.foto.entfernen')}</button>
      ) : (
        <label className="knopf klein leise social-foto-knopf">
          {t('social.foto.waehlen')}
          <input type="file" accept="image/*" className="unsichtbar" onChange={(ev) => { waehleFoto(b.id, ev.target.files?.[0]); ev.target.value = '' }} />
        </label>
      )}
    </Karte>
  )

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
        <div className="social-farben" role="group" aria-label={t('social.farbe.titel')}>
          <span className="social-farben-titel">{t('social.farbe.titel')}</span>
          {[eigene, ...VORSCHLAEGE.filter((v) => v !== eigene)].map((v, i) => (
            <button key={v} type="button" className={`farbfeld ${(farbe ?? eigene) === v ? 'aktiv' : ''}`} style={{ background: v }}
              aria-pressed={(farbe ?? eigene) === v} title={i === 0 ? t('social.farbe.eigene') : v} aria-label={i === 0 ? t('social.farbe.eigene') : v}
              onClick={() => setFarbe(i === 0 ? null : v)}>{i === 0 && <span aria-hidden>★</span>}</button>
          ))}
          <label className="farbfeld frei" title={t('social.farbe.frei')}>
            <input type="color" value={farbe ?? eigene} aria-label={t('social.farbe.frei')}
              onChange={(ev) => { if (FARB_MUSTER.test(ev.target.value)) setFarbe(ev.target.value) }} />
          </label>
        </div>
        <p className="feld-hilfe social-foto">{t('social.foto.text')}</p>
      </div>

      {!mittel ? <p className="hand kuli">…</p> : (
        <>
          <ul className={`beitrag-liste beitrag-liste-${format}`}>{beitraege.map(karte)}</ul>
          <h3 className="social-zwischen">{t('social.saisonSeite.titel')}</h3>
          <p className="feld-hilfe">{t('social.saisonSeite.text')}</p>
          <ul className={`beitrag-liste beitrag-liste-${format}`}>{saison.map(karte)}</ul>
        </>
      )}
    </section>
  )
}
