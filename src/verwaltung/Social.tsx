import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { BILDFORMATE, BILDGROESSE, ladeSchriften, zeichneBeitrag, type BildFormat, type Marke, type Mittel } from '../lib/bild'
import { BILD_AUSWAHL } from '../lib/bildLesen'
import { HOECHSTENS, ladeBild, ladeTeamFotos, loescheTeamFoto, speichereTeamFoto, type Fortschritt } from '../services/fotos'
import { BEITRAEGE, beitrag, EINGABE_ZU, liefertageDerWoche, saisonBeitrag, type Beitrag, type BeitragsArt, type BeitragsEingabe, type Motiv } from '../shared/beitraege'
import { FARB_MUSTER, lesbar } from '../shared/farbe'
import { wochentag } from '../shared/format'
import { SAISON, werbekalender } from '../shared/werbekalender'
import { wandzeit } from '../shared/zeit'
import type { WerbungsInhalt } from './Werbung'

/** Schriften einmal laden; bis dahin zeichnet nichts, sonst stünde kurz die Ersatzschrift da. */
function useSchriften() {
  const [da, setDa] = useState(false)
  useEffect(() => {
    let aktiv = true
    ladeSchriften()
      .catch((f: unknown) => console.error('Schriften für Beiträge nicht geladen', f))
      .finally(() => { if (aktiv) setDa(true) })
    return () => { aktiv = false }
  }, [])
  return da
}

const beispielUrl = (m: Motiv) => `${import.meta.env.BASE_URL}beispielfotos/${m}.webp`
/** 240 px breit, für den Auswahlstreifen: Das volle Motiv (1080 px, bis 300 KB) kommt erst auf die Leinwand. */
const vorschauUrl = (m: Motiv) => `${import.meta.env.BASE_URL}beispielfotos/klein/${m}.webp`

/** Beispielfotos erst laden, wenn ein Beitrag auf der Seite sie braucht, und dann behalten. */
function useBeispielFotos(motive: Motiv[]) {
  const [bilder, setBilder] = useState<Partial<Record<Motiv, HTMLImageElement>>>({})
  const angefragt = useRef(new Set<Motiv>())
  const schluessel = [...new Set(motive)].sort().join(',')
  // Ohne Abbruch beim Aufräumen: Jedes Foto wird nur einmal angefragt, und ein späteres setBilder nach dem
  // Verlassen der Seite schadet nicht. Mit Abbruch ginge ein Foto verloren, wenn der Effekt neu läuft.
  useEffect(() => {
    for (const m of schluessel.split(',').filter(Boolean) as Motiv[]) {
      if (angefragt.current.has(m)) continue
      angefragt.current.add(m)
      const bild = new Image()
      bild.onload = () => setBilder((alt) => ({ ...alt, [m]: bild }))
      bild.onerror = () => { angefragt.current.delete(m); console.warn('Beispielfoto fehlt', m) }
      bild.src = beispielUrl(m)
    }
  }, [schluessel])
  return bilder
}

interface Geladen { id: string; pfad: string; url: string; bild: HTMLImageElement }

function alsBild(id: string, pfad: string, daten: Blob): Promise<Geladen> {
  const url = URL.createObjectURL(daten)
  const bild = new Image()
  return new Promise((fertig, fehler) => {
    bild.onload = () => fertig({ id, pfad, url, bild })
    bild.onerror = () => { URL.revokeObjectURL(url); fehler(new Error('Foto nicht lesbar')) }
    bild.src = url
  })
}

type FotoFehler = { art: 'laden' | 'speichern' | 'unlesbar' | 'zu-gross' | 'voll' | 'nichtErlaubt' | 'verbindung'; code?: string } | null

/**
 * Warum ein Foto nicht hochging, so genau es geht. Die Gründe kommen aus services/fotos.ts (Lesen, Verkleinern) und
 * aus der Function fotoHochladen; was keinen eigenen Text hat, zeigt wenigstens seinen Code – sonst sieht man in
 * Produktion nur „hat nicht geklappt“ und weiß nicht, woran.
 */
function fehlerAus(f: unknown): NonNullable<FotoFehler> {
  const grund = (f as Error | null)?.message ?? ''
  const code = String((f as { code?: unknown } | null)?.code ?? '')
  if (grund === 'unlesbar' || grund === 'kein-jpeg') return { art: 'unlesbar' }
  if (grund === 'zu-gross') return { art: 'zu-gross' }
  if (grund === 'voll') return { art: 'voll' }
  if (grund === 'kein-mitglied' || code === 'functions/permission-denied' || code === 'functions/unauthenticated') return { art: 'nichtErlaubt' }
  if (grund === 'keine-verbindung' || code === 'functions/unavailable') return { art: 'verbindung' }
  return { art: 'speichern', code: code || grund || 'unbekannt' }
}

/** Was gerade hochgeht: das wievielte Foto von wie vielen, und für welchen Beitrag (oder für die Sammlung oben). */
type Hochladen = Fortschritt & { nr: number; von: number; fuer: string | null }

/** Die Fotos des Teams aus Storage (`services/fotos.ts`); als Blob geladen, damit das Canvas sie lesen darf. */
function useTeamFotos(baeckereiId: string) {
  const [fotos, setFotos] = useState<Geladen[]>([])
  const [laedt, setLaedt] = useState(true)
  const [fehler, setFehler] = useState<FotoFehler>(null)
  const [hochladen, setHochladen] = useState<Hochladen | null>(null)
  const offen = useRef<Geladen[]>([])
  useEffect(() => { offen.current = fotos }, [fotos])
  useEffect(() => {
    let aktiv = true
    setLaedt(true)
    ladeTeamFotos(baeckereiId)
      .then((alle) => Promise.all(alle.map((f) => alsBild(f.id, f.pfad, f.daten).catch(() => null))))
      .then((geladen) => { if (aktiv) setFotos(geladen.filter((g): g is Geladen => g !== null)) })
      .catch((f: unknown) => { console.warn('Fotos nicht geladen', f); if (aktiv) setFehler({ art: 'laden' }) })
      .finally(() => { if (aktiv) setLaedt(false) })
    return () => { aktiv = false }
  }, [baeckereiId])
  // Beim Verlassen der Seite die Fotos wieder freigeben.
  useEffect(() => () => { for (const f of offen.current) URL.revokeObjectURL(f.url) }, [])

  /** Lädt die Dateien hoch (höchstens bis zur Grenze) und gibt die Kennung des ersten neuen Fotos zurück. */
  const hinzufuegen = useCallback(async (dateien: File[], fuer: string | null = null): Promise<string | null> => {
    setFehler(null)
    const neu: Geladen[] = []
    const von = Math.min(dateien.length, HOECHSTENS - offen.current.length)
    try {
      for (const [i, datei] of dateien.slice(0, von).entries()) {
        try {
          const f = await speichereTeamFoto(baeckereiId, datei, (s) => setHochladen({ ...s, nr: i + 1, von, fuer }))
          const geladen = await alsBild(f.id, f.pfad, f.daten)
          neu.push(geladen)
          // Gleich zeigen, nicht erst am Ende: Bei mehreren Fotos sieht man so, dass es vorangeht.
          setFotos((alt) => [geladen, ...alt])
        } catch (f) {
          console.warn('Foto nicht gespeichert', f)
          setFehler(fehlerAus(f))
        }
      }
    } finally {
      setHochladen(null)
    }
    return neu[0]?.id ?? null
  }, [baeckereiId])
  const loeschen = useCallback(async (foto: Geladen) => {
    setFehler(null)
    try {
      await loescheTeamFoto(foto.pfad)
    } catch (f) {
      console.warn('Foto nicht gelöscht', f)
      setFehler(fehlerAus(f))
      return
    }
    URL.revokeObjectURL(foto.url)
    setFotos((alt) => alt.filter((f) => f.id !== foto.id))
  }, [])
  return { fotos, laedt, fehler, hochladen, hinzufuegen, loeschen }
}

/** Welcher Beitrag welches Foto zeigt; gemerkt auf diesem Gerät – jede:r im Team stellt sich die Beiträge selbst zusammen. */
function useZuordnung(baeckerei: string) {
  const schluessel = `semmelpost-social-fotos-${baeckerei}`
  const [zuordnung, setZuordnung] = useState<Record<string, string>>(() => {
    try { return JSON.parse(localStorage.getItem(schluessel) ?? '{}') as Record<string, string> } catch { return {} }
  })
  const setze = useCallback((beitragId: string, fotoId: string | null) => setZuordnung((alt) => {
    const neu = { ...alt }
    if (fotoId) neu[beitragId] = fotoId
    else delete neu[beitragId]
    try { localStorage.setItem(schluessel, JSON.stringify(neu)) } catch { /* privates Fenster: gilt nur bis zum Neuladen */ }
    return neu
  }), [schluessel])
  return [zuordnung, setze] as const
}

/**
 * Das Logo der Bäckerei fürs Canvas, über die Function bildLaden: Direkt aus Storage geladen dürfte das Canvas
 * es ohne CORS-Freigabe am Bucket nicht verwenden. Ohne Logo steht in der Fußzeile nur der Name.
 */
function useLogo(pfad: string | null) {
  const [logo, setLogo] = useState<HTMLImageElement | null>(null)
  useEffect(() => {
    setLogo(null)
    if (!pfad) return
    let aktiv = true
    let url: string | null = null
    ladeBild(pfad)
      .then((daten) => {
        if (!aktiv) return
        url = URL.createObjectURL(daten)
        const bild = new Image()
        bild.onload = () => { if (aktiv) setLogo(bild) }
        bild.src = url
      })
      .catch((f: unknown) => console.warn('Logo für Beiträge nicht geladen', f))
    return () => { aktiv = false; if (url) URL.revokeObjectURL(url) }
  }, [pfad])
  return logo
}

/** Ohne eigene Farbe gilt auf dem Zettel Tusche – die Beiträge sehen dann genauso aus. */
const TUSCHE = '#24211d'
/** Weitere Vorschläge, die zu einer Bäckerei passen; alle dunkel genug für weiße Schrift. */
const VORSCHLAEGE = ['#24211d', '#7a4a24', '#9e2a3f', '#2f6b4f', '#2d47a8', '#6b4a8a']

/** Die Vorschau ist kleiner gezeichnet; heruntergeladen wird in voller Größe. */
const VORSCHAU = 0.4

function Karte({ b, format, marke, foto, logo, datei, titel, children }: {
  b: Beitrag; format: BildFormat; marke: Marke; foto: HTMLImageElement | null; logo: HTMLImageElement | null; datei: string; titel: string; children?: ReactNode
}) {
  const { t } = useTranslation('verwaltung')
  const leinwand = useRef<HTMLCanvasElement>(null)
  const { w, h } = BILDGROESSE[format]
  const mittel = useMemo<Mittel>(() => ({ foto, logo }), [foto, logo])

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
 * die Kundschaft merken soll. Jeder Beitrag zeigt ein Foto: ein eigenes der Bäckerei oder, bis dahin,
 * ein Beispielfoto zum Anlass (Ostern, Advent, …). Eigene Fotos teilt das Team, öffentlich sind sie nicht.
 */
export function Social({ w, ziel, baeckereiId, logoPfad }: { w: WerbungsInhalt; ziel?: string | null; baeckereiId: string; logoPfad: string | null }) {
  const { t } = useTranslation('verwaltung')
  const { seite, f, loc } = w
  const [format, setFormat] = useState<BildFormat>('feed')
  const [eingabe, setEingabe] = useState<BeitragsEingabe>({})
  // Vorgeschlagen ist immer die Farbe der Bäckerei; eine andere gilt nur hier und wird nicht gespeichert.
  const eigene = seite.farbe ?? TUSCHE
  const [farbe, setFarbe] = useState<string | null>(null)
  const schriften = useSchriften()
  const logo = useLogo(logoPfad)
  const { fotos, laedt, fehler, hochladen, hinzufuegen, loeschen } = useTeamFotos(baeckereiId)
  const [zuordnung, setzeFoto] = useZuordnung(seite.slug)

  const marke = useMemo<Marke>(() => ({ name: seite.name, adresse: w.adresse, farbe: lesbar(farbe ?? eigene) ?? eigene }), [seite.name, farbe, eigene, w.adresse])
  const kontext = { seite, eingabe, loc, wann: w.wann, schluss: w.schluss }
  const uebersetze = (s: string, werte?: Record<string, string | number>) => f(s, werte ?? {})
  const beitraege = BEITRAEGE.map((art) => beitrag(art, kontext, uebersetze))
  // Feste der nächsten zehn Wochen, wie im Kalender; dazu eine Karte, auf der man jedes andere wählt.
  const kommende = [...new Set(werbekalender(wandzeit(new Date()), seite.einstellungen, 10).filter((x) => x.art !== 'urlaub').map((x) => x.schluessel))]
  // Die Karte „anderes Fest“ zeigt nur Feste, die oben keine eigene Karte haben. Wäre dort ein kommendes gewählt,
  // fiele die Karte samt Auswahl weg (das Fest steht ja schon oben), und die Seite spränge an eine andere Stelle.
  const nichtKommende = SAISON.filter((s) => !kommende.includes(s))
  const [gewaehlt, setAndere] = useState<string>(() => (ziel && nichtKommende.includes(ziel) ? ziel : nichtKommende[0] ?? ''))
  // Wird ein gewähltes Fest mit der Zeit zu einem kommenden, nimmt die Karte das nächste freie.
  const andere = nichtKommende.includes(gewaehlt) ? gewaehlt : nichtKommende[0] ?? null
  const saison = [...kommende, ...(andere ? [andere] : [])].map((s) => saisonBeitrag(s, kontext, uebersetze))
  const beispiele = useBeispielFotos([...beitraege, ...saison].map((b) => b.motiv))

  // Aus dem Kalender kommend: zum passenden Beitrag springen.
  useEffect(() => {
    const id = ziel ?? (w.anlass !== 'allgemein' ? w.anlass : null)
    if (id) document.getElementById(`beitrag-${id}`)?.scrollIntoView({ block: 'center' })
  }, [ziel, w.anlass, schriften])

  const fotoVon = (b: Beitrag) => fotos.find((x) => x.id === zuordnung[b.id]) ?? null
  const neueFotos = async (dateien: FileList | null, fuer?: string) => {
    const id = await hinzufuegen([...(dateien ?? [])], fuer ?? null)
    if (id && fuer) setzeFoto(fuer, id)
  }
  const voll = fotos.length >= HOECHSTENS
  // Während etwas hochgeht, keine zweite Auswahl: Beide würden sonst um dieselben freien Plätze laufen.
  const beschaeftigt = hochladen !== null

  /** Balken und Text, solange Fotos hochgehen. Beim Vorbereiten (Lesen, Verkleinern) ohne Anteil. */
  const fortschritt = (h: Hochladen) => {
    const prozent = h.schritt === 'hochladen' ? Math.round(h.anteil * 100) : null
    const text = prozent === null ? t('social.foto.vorbereiten', h) : t('social.foto.hochladen', { ...h, prozent })
    return (
      <p className="hochladen" role="status">
        {prozent === null ? <progress aria-label={text} /> : <progress aria-label={text} max={100} value={prozent} />}
        <span>{text}</span>
      </p>
    )
  }

  const zusatz = (b: Beitrag) => {
    if (b.art === 'saison') {
      if (kommende.includes(b.id)) return null
      // Die kommenden Feste stehen trotzdem in der Liste, weil man sie dort sucht: Sie springen zu ihrer Karte oben.
      const waehle = (s: string) => {
        if (kommende.includes(s)) document.getElementById(`beitrag-${s}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
        else setAndere(s)
      }
      return (
        <label className="feld">
          <span>{t('social.saisonSeite.andere')}</span>
          <select value={andere ?? ''} onChange={(ev) => waehle(ev.target.value)}>
            {nichtKommende.map((s) => <option key={s} value={s}>{t(`kalender.ereignisse.${s}.name`)}</option>)}
            {kommende.length > 0 && (
              <optgroup label={t('social.saisonSeite.schonOben')}>
                {kommende.map((s) => <option key={s} value={s}>{t(`kalender.ereignisse.${s}.name`)}</option>)}
              </optgroup>
            )}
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

  /** Unter jedem Bild: Beispielfoto oder eines der eigenen, und ein neues direkt für diesen Beitrag. */
  const fotowahl = (b: Beitrag) => {
    const gewaehlt = fotoVon(b)?.id ?? null
    return (
      <>
        <div className="social-fotowahl" role="radiogroup" aria-label={t('social.foto.auswahl')}>
          <button type="button" role="radio" aria-checked={gewaehlt === null} className={gewaehlt === null ? 'aktiv' : ''}
            title={t('social.foto.beispiel')} onClick={() => setzeFoto(b.id, null)}>
            <img src={vorschauUrl(b.motiv)} alt={t('social.foto.beispiel')} loading="lazy" />
          </button>
          {fotos.map((x, i) => (
            <button key={x.id} type="button" role="radio" aria-checked={gewaehlt === x.id} className={gewaehlt === x.id ? 'aktiv' : ''}
              title={t('social.foto.eigenes', { nr: i + 1 })} onClick={() => setzeFoto(b.id, x.id)}>
              <img src={x.url} alt={t('social.foto.eigenes', { nr: i + 1 })} />
            </button>
          ))}
          {!voll && (
            <label className={`social-fotowahl-neu ${beschaeftigt ? 'gesperrt' : ''}`} title={t('social.foto.waehlen')}>
              <span aria-hidden>+</span>
              <input type="file" accept={BILD_AUSWAHL} className="unsichtbar" aria-label={t('social.foto.waehlen')} disabled={beschaeftigt}
                onChange={(ev) => { void neueFotos(ev.target.files, b.id); ev.target.value = '' }} />
            </label>
          )}
        </div>
        {hochladen?.fuer === b.id && fortschritt(hochladen)}
        {gewaehlt === null && <p className="feld-hilfe social-beispiel">{t('social.foto.beispielHinweis')}</p>}
      </>
    )
  }

  const karte = (b: Beitrag) => (
    <Karte key={b.id} b={b} format={format} marke={marke} logo={logo}
      foto={fotoVon(b)?.bild ?? beispiele[b.motiv] ?? null}
      datei={`${seite.slug}-${b.id}-${format}.png`}
      titel={b.art === 'saison' ? t(`kalender.ereignisse.${b.id}.name`) : t(`social.beitrag.${b.art}.name`)}>
      {fotowahl(b)}
      {zusatz(b)}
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
      </div>

      <div className="social-eigene">
        <h3>{t('social.foto.titel')}</h3>
        <p className="feld-hilfe">{t('social.foto.text')}</p>
        {fotos.length > 0 ? (
          <ul className="social-eigene-liste">
            {fotos.map((x, i) => (
              <li key={x.id}>
                <img src={x.url} alt={t('social.foto.eigenes', { nr: i + 1 })} />
                <button type="button" className="social-eigene-weg" aria-label={`${t('social.foto.entfernen')}: ${t('social.foto.eigenes', { nr: i + 1 })}`}
                  title={t('social.foto.entfernen')} onClick={() => { if (window.confirm(t('social.foto.entfernenFrage'))) void loeschen(x) }}>×</button>
              </li>
            ))}
          </ul>
        ) : <p className="feld-hilfe">{laedt ? '…' : t('social.foto.keine')}</p>}
        {voll ? <p className="feld-hilfe">{t('social.foto.voll', { anzahl: HOECHSTENS })}</p> : (
          <label className={`knopf klein social-foto-knopf ${beschaeftigt ? 'gesperrt' : ''}`}>
            {t('social.foto.waehlen')}
            <input type="file" accept={BILD_AUSWAHL} multiple className="unsichtbar" disabled={beschaeftigt}
              onChange={(ev) => { void neueFotos(ev.target.files); ev.target.value = '' }} />
          </label>
        )}
        {hochladen && fortschritt(hochladen)}
        {fehler && <p className="fehlermeldung" role="alert">{fehler.art === 'voll' ? t('social.foto.voll', { anzahl: HOECHSTENS }) : t(`social.foto.fehler.${fehler.art}`, { code: fehler.code })}</p>}
      </div>

      {!schriften ? <p className="hand kuli">…</p> : (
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
