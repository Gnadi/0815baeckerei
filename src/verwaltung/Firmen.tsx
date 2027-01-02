import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { DauerFormular, DauerPlanListe } from '../components/DauerFormular'
import { Haken } from '../components/Kreis'
import { useLocale } from '../i18n/useLocale'
import { fehlerCode } from '../services/fehlergrund'
import { firmaDauerVerwalten, firmaLinkErneuern, firmaLoeschen, firmaSpeichern, ladeFirmen, type VerwalteteFirma } from '../services/firmen'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import { ladeProdukte, type GespeichertesProdukt } from '../services/sortiment'
import { hatPlan, produkteIm, WOCHE } from '../shared/dauer'
import { MAX_ORTE, pruefeFirma, type FirmenDaten, type FirmenOrt } from '../shared/firma'
import { betragFeld, datumKurz, euro, wochentagKurz } from '../shared/format'
import { preisAus } from '../shared/pruefen'
import { darf } from '../shared/rechte'
import { KopierKnopf } from './KopierKnopf'
import { Monatsaufstellung } from './Monatsaufstellung'

const tagMit = (w: number) => new Date(2026, 10, 1 + w)
/** "5:30" → "05:30" für <input type="time">. */
const zweistellig = (z: string) => z.padStart(5, '0')
const neueOrtId = () => [...crypto.getRandomValues(new Uint8Array(10))].map((n) => (n % 36).toString(36)).join('')
const leererOrt = (): FirmenOrt => ({ id: neueOrtId(), name: '', strasse: '', hausnummer: '', stock: '', plz: '', zeit: '6:00', hinweis: '' })
const leereFirma = (sprache: 'de' | 'en'): FirmenDaten => ({
  name: '', uid: '', ansprechperson: '', email: '', telefon: '', rechnungsadresse: '', orte: [leererOrt()], preise: [],
  liefertage: [1, 2, 3, 4, 5, 6], bestellschluss: { tageVorher: 1, uhrzeit: '12:00' }, sprache, aktiv: true,
})

/** Fehler der Firmen: eigene Texte, sonst die allgemeinen der Verwaltung. */
function FirmenFehler({ code }: { code: string | null }) {
  const { t } = useTranslation(['verwaltung', 'konto'])
  if (!code) return null
  return <p className="fehlermeldung" role="alert">{t([`verwaltung:firmen.fehler.${code}`, `konto:fehler.${code}`, 'konto:fehler.unbekannt'])}</p>
}

/**
 * Geschäftskund:innen: Hotels, Cafés, Büros mit eigener Preisliste, Lieferorten und Rechnung. Jede bekommt einen
 * geheimen Link zu ihrem Bestellblatt. Gespeichert ist vom Link nur ein Hash – anzeigen lässt er sich deshalb
 * genau einmal, danach hilft nur ein neuer.
 */
export function Firmen({ b }: { b: VerwalteteBaeckerei }) {
  const { t } = useTranslation('verwaltung')
  const loc = useLocale()
  const [firmen, setFirmen] = useState<VerwalteteFirma[] | null>(null)
  const [sortiment, setSortiment] = useState<GespeichertesProdukt[]>([])
  const [fehler, setFehler] = useState<string | null>(null)
  const [meldung, setMeldung] = useState<string | null>(null)
  const [link, setLink] = useState<{ name: string; url: string; gesendet: boolean } | null>(null)
  /** Die ID der Firma im Formular, 'neu' oder null. */
  const [offen, setOffen] = useState<string | null>(null)
  /** Die Firma, deren Wochenplan gerade offen ist. */
  const [dauerOffen, setDauerOffen] = useState<string | null>(null)
  const [ansicht, setAnsicht] = useState<'firmen' | 'aufstellung'>('firmen')
  const [laeuft, setLaeuft] = useState(false)
  const linkKasten = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let aktiv = true
    Promise.all([ladeFirmen(b.id), ladeProdukte(b.id)])
      .then(([f, p]) => { if (aktiv) { setFirmen(f); setSortiment(p) } })
      .catch((f: unknown) => { if (aktiv) { setFehler(fehlerCode(f)); setFirmen([]) } })
    return () => { aktiv = false }
  }, [b.id])
  // Der Link ist nur jetzt zu sehen: Er darf nicht oberhalb des Bildschirms auftauchen.
  useEffect(() => { if (link) { linkKasten.current?.scrollIntoView({ block: 'center' }); linkKasten.current?.focus() } }, [link])

  const aktion = async (tun: () => Promise<void>) => {
    setFehler(null)
    setMeldung(null)
    setLink(null)
    setLaeuft(true)
    try { await tun() } catch (f) { setFehler(fehlerCode(f)) } finally { setLaeuft(false) }
  }
  const erneuern = (f: VerwalteteFirma, senden: boolean) => {
    if (!window.confirm(t(senden ? 'firmen.erneuernFrageMail' : 'firmen.erneuernFrage', { name: f.name, email: f.email }))) return
    aktion(async () => {
      const e = await firmaLinkErneuern({ baeckereiId: b.id, id: f.id, senden })
      setLink({ name: f.name, url: e.link, gesendet: senden })
      setFirmen(await ladeFirmen(b.id))
    })
  }
  const loeschen = (f: VerwalteteFirma) => {
    if (!window.confirm(t('firmen.loeschenFrage', { name: f.name }))) return
    aktion(async () => {
      await firmaLoeschen({ baeckereiId: b.id, id: f.id })
      setFirmen((alle) => (alle ?? []).filter((x) => x.id !== f.id))
      setMeldung(t('firmen.geloescht', { name: f.name }))
    })
  }
  const gespeichert = async (e: { link?: string }, name: string, senden: boolean) => {
    setOffen(null)
    setFehler(null)
    if (e.link) setLink({ name, url: e.link, gesendet: senden })
    else setMeldung(t('firmen.gespeichert', { name }))
    try { setFirmen(await ladeFirmen(b.id)) } catch (f) { setFehler(fehlerCode(f)) }
  }

  const dauerFormular = (f: VerwalteteFirma) => {
    const mitPreis = new Map(f.preise.map((p) => [p.produktId, p]))
    const imPlan = produkteIm(f.dauer.plan)
    // Wie auf dem Bestellblatt: die Preisliste in der Reihenfolge des Sortiments, und was nur noch im Plan steht.
    const zeilen = sortiment.filter((p) => mitPreis.has(p.id) && (p.aktiv || imPlan.has(p.id))).map((p) => ({ id: p.id, name: p.name, hoechstens: mitPreis.get(p.id)!.hoechstens, weg: !p.aktiv }))
    const rest = [...imPlan].filter((pid) => !zeilen.some((z) => z.id === pid)).map((pid) => ({ id: pid, name: f.dauer.namen[pid] ?? pid, hoechstens: null, weg: true }))
    return (
      <DauerFormular
        orte={f.orte} liefertage={f.liefertage} dauer={f.dauer} produkte={[...zeilen, ...rest]}
        speichern={async (plan, pause) => {
          await firmaDauerVerwalten({ baeckereiId: b.id, id: f.id, dauer: { plan, pause } })
          setFirmen(await ladeFirmen(b.id))
          setDauerOffen(null)
          setMeldung(t('firmen.dauerGespeichert', { name: f.name }))
        }}
        abbrechen={() => setDauerOffen(null)}
      />
    )
  }

  if (!firmen) return <section className="verwaltung-abschnitt erster"><h2>{t('firmen.titel')}</h2><p className="hand kuli">…</p></section>

  const formular = (f: VerwalteteFirma | null) => (
    <FirmaFormular key={f?.id ?? 'neu'} b={b} sortiment={sortiment} firma={f} fertig={gespeichert} abbrechen={() => setOffen(null)} />
  )
  // Die Aufstellung liest Bestellungen: Wer nur das Recht „firmen“ hat, bekäme von den Regeln eine Absage.
  const wahl = darf(b.mitgliedschaft, 'bestellungen') && (
    <div className="chips nicht-drucken" role="group" aria-label={t('firmen.aufstellung.ansicht')}>
      {(['firmen', 'aufstellung'] as const).map((a) => (
        <button key={a} type="button" className={ansicht === a ? 'aktiv' : ''} aria-pressed={ansicht === a} onClick={() => setAnsicht(a)}>{t(a === 'firmen' ? 'firmen.aufstellung.firmen' : 'firmen.aufstellung.titel')}</button>
      ))}
    </div>
  )
  if (ansicht === 'aufstellung') {
    return (
      <section className="verwaltung-abschnitt erster bestellungen">
        <h2 className="nicht-drucken">{t('firmen.titel')}</h2>
        {wahl}
        <Monatsaufstellung b={b} firmen={firmen} />
      </section>
    )
  }
  // Ohne Preis bei irgendeiner Firma steht solches Gebäck nirgends; das fiele sonst niemandem auf.
  const ohnePreis = sortiment.filter((p) => p.nurFirmen && p.aktiv && !firmen.some((f) => f.preise.some((x) => x.produktId === p.id)))
  return (
    <section className="verwaltung-abschnitt erster">
      <h2>{t('firmen.titel')}</h2>
      {wahl}
      <p className="feld-hilfe">{t('firmen.text')}</p>
      {firmen.length > 0 && ohnePreis.length > 0 && <p className="sortiment-hinweis" role="status">{t('firmen.ohnePreis', { count: ohnePreis.length, namen: ohnePreis.map((p) => p.name).join(', ') })}</p>}
      <FirmenFehler code={fehler} />
      {meldung && <p className="erfolg" role="status">{meldung}</p>}
      {link && (
        <div className="firmen-link" ref={linkKasten} tabIndex={-1} role="status">
          <strong>{t('firmen.linkTitel', { name: link.name })}</strong>
          <code>{link.url}</code>
          <p className="feld-hilfe">{t(link.gesendet ? 'firmen.linkGesendet' : 'firmen.linkText')}</p>
          <p className="knopf-reihe"><KopierKnopf text={link.url} beschriftung={t('firmen.linkKopieren')} /></p>
        </div>
      )}
      {offen === 'neu' ? formular(null) : (
        <p><button type="button" className="knopf klein" onClick={() => { setOffen('neu'); setMeldung(null); setLink(null) }}>{t('firmen.neu')}</button></p>
      )}
      {firmen.length === 0 && offen !== 'neu' && <p className="feld-hilfe">{t('firmen.leer')}</p>}
      <ol className="bestell-liste">
        {firmen.map((f) => (
          <li key={f.id} className={`bestell-karte ${f.aktiv ? '' : 'status-storniert'}`}>
            {offen === f.id ? formular(f) : (
              <>
                <div className="bestell-kopf"><strong>{f.name}</strong>{!f.aktiv && <> <span className="abzeichen">{t('firmen.pausiert')}</span></>}</div>
                <p>{[f.ansprechperson, f.email, f.telefon].filter(Boolean).join(' · ')}</p>
                <p>{f.orte.map((o) => `${o.name || `${o.strasse} ${o.hausnummer}`} (${t('firmen.abZeit', { zeit: o.zeit })})`).join(', ')}</p>
                <p className="feld-hilfe">
                  {WOCHE.filter((w) => f.liefertage.includes(w)).map((w) => wochentagKurz(tagMit(w), loc)).join(', ')} · {t('firmen.schlussKurz', { count: f.bestellschluss.tageVorher, uhr: f.bestellschluss.uhrzeit })} · {t('firmen.preiseZahl', { count: f.preise.length })}
                  {f.linkAm && ` · ${t('firmen.linkSeit', { datum: datumKurz(f.linkAm, loc) })}`}
                </p>
                {dauerOffen === f.id ? dauerFormular(f) : hatPlan(f.dauer.plan) && (
                  <div className="dauer-kurz"><strong>{t('firmen.dauer')}</strong><DauerPlanListe dauer={f.dauer} orte={f.orte} /></div>
                )}
                <div className="knopf-reihe">
                  <button type="button" className="knopf klein leise" disabled={laeuft} onClick={() => { setOffen(f.id); setDauerOffen(null); setMeldung(null); setLink(null) }}>{t('firmen.bearbeiten')}</button>
                  {f.aktiv && dauerOffen !== f.id && <button type="button" className="knopf klein leise" disabled={laeuft} onClick={() => { setDauerOffen(f.id); setOffen(null); setMeldung(null); setLink(null) }}>{t('firmen.dauer')}</button>}
                  <button type="button" className="knopf klein leise" disabled={laeuft} onClick={() => erneuern(f, true)}>{t('firmen.linkSchicken')}</button>
                  <button type="button" className="link-knopf" disabled={laeuft} onClick={() => erneuern(f, false)}>{t('firmen.linkZeigen')}</button>
                  <button type="button" className="link-knopf gefahr" disabled={laeuft} onClick={() => loeschen(f)}>{t('firmen.loeschen')}</button>
                </div>
              </>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}

/** Was im Formular steht, solange getippt wird: Preise als Text, damit „0,4“ auf dem Weg zu „0,45“ erlaubt ist. */
type PreisFelder = Record<string, { preis: string; hoechstens: string }>

function FirmaFormular({ b, sortiment, firma, fertig, abbrechen }: {
  b: VerwalteteBaeckerei; sortiment: GespeichertesProdukt[]; firma: VerwalteteFirma | null
  fertig: (e: { link?: string }, name: string, senden: boolean) => void; abbrechen: () => void
}) {
  const { t } = useTranslation('verwaltung')
  const loc = useLocale()
  const [d, setD] = useState<FirmenDaten>(() => {
    if (!firma) return leereFirma(b.stammdaten.sprache)
    const { id: _id, linkAm: _linkAm, dauer: _dauer, ...daten } = firma
    return daten.orte.length ? daten : { ...daten, orte: [leererOrt()] }
  })
  const [preise, setPreise] = useState<PreisFelder>(() => Object.fromEntries((firma?.preise ?? []).map((p) => [p.produktId, { preis: betragFeld(p.preis, loc), hoechstens: p.hoechstens === null ? '' : String(p.hoechstens) }])))
  const [rabatt, setRabatt] = useState('')
  const [senden, setSenden] = useState(!firma)
  const [fehler, setFehler] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)

  const setze = <K extends keyof FirmenDaten>(k: K, v: FirmenDaten[K]) => setD((x) => ({ ...x, [k]: v }))
  const setzeOrt = (i: number, teil: Partial<FirmenOrt>) => setze('orte', d.orte.map((o, j) => (j === i ? { ...o, ...teil } : o)))
  const setzePreis = (id: string, teil: Partial<PreisFelder[string]>) => setPreise((p) => ({ ...p, [id]: { ...(p[id] ?? { preis: '', hoechstens: '' }), ...teil } }))
  const fuelle = () => {
    const prozent = Number(rabatt.replace(',', '.') || '0')
    if (!Number.isFinite(prozent) || prozent < 0 || prozent > 100) return
    setPreise((alt) => Object.fromEntries(sortiment.map((p) => [p.id, { hoechstens: alt[p.id]?.hoechstens ?? '', preis: betragFeld(Math.round(p.preis * (100 - prozent)) / 100, loc) }])))
  }

  const absenden = async (ev: FormEvent) => {
    ev.preventDefault()
    const geprueft = pruefeFirma({
      ...d,
      // Leere Preise heißen „bekommt diese Firma nicht“. Was es im Sortiment nicht mehr gibt, fällt beim Speichern weg.
      preise: sortiment.filter((p) => preise[p.id]?.preis.trim()).map((p) => ({
        produktId: p.id, preis: preisAus(preise[p.id].preis), hoechstens: preise[p.id].hoechstens.trim() ? Number(preise[p.id].hoechstens) : null,
      })),
    })
    if (!geprueft.ok) { setFehler(geprueft.grund); return }
    setFehler(null)
    setLaeuft(true)
    try {
      const e = await firmaSpeichern({ baeckereiId: b.id, id: firma?.id, firma: geprueft.wert, senden: !firma && senden })
      fertig(e, geprueft.wert.name, senden)
    } catch (f) {
      setFehler(fehlerCode(f))
      setLaeuft(false)
    }
  }

  return (
    <form className="eintragen firmen-formular" onSubmit={absenden}>
      <h3>{firma ? t('firmen.bearbeitenTitel', { name: firma.name }) : t('firmen.neuTitel')}</h3>
      <label className="feld"><span>{t('firmen.name')}</span><input required minLength={2} maxLength={80} value={d.name} onChange={(e) => setze('name', e.target.value)} /></label>
      <div className="feld-reihe zweispaltig">
        <label className="feld"><span>{t('firmen.ansprechperson')}</span><input maxLength={80} value={d.ansprechperson} onChange={(e) => setze('ansprechperson', e.target.value)} /></label>
        <label className="feld"><span>{t('firmen.telefon')}</span><input type="tel" maxLength={40} value={d.telefon} onChange={(e) => setze('telefon', e.target.value)} /></label>
      </div>
      <div className="feld-reihe zweispaltig">
        <label className="feld">
          <span>{t('firmen.email')}</span>
          <input required type="email" maxLength={120} value={d.email} onChange={(e) => setze('email', e.target.value)} />
          <small className="feld-hilfe">{t('firmen.emailHilfe')}</small>
        </label>
        <label className="feld">
          <span>{t('firmen.sprache')}</span>
          <select value={d.sprache} onChange={(e) => setze('sprache', e.target.value === 'en' ? 'en' : 'de')}>
            <option value="de">Deutsch</option>
            <option value="en">English</option>
          </select>
        </label>
      </div>
      <div className="feld-reihe zweispaltig">
        <label className="feld"><span>{t('firmen.rechnungsadresse')}</span><textarea rows={3} maxLength={300} value={d.rechnungsadresse} onChange={(e) => setze('rechnungsadresse', e.target.value)} /></label>
        <label className="feld"><span>{t('firmen.uid')}</span><input maxLength={20} value={d.uid} onChange={(e) => setze('uid', e.target.value)} /></label>
      </div>

      <h4>{t('firmen.orte')}</h4>
      {d.orte.map((o, i) => (
        <fieldset key={o.id} className="firmen-ort">
          <legend>{d.orte.length > 1 ? t('firmen.ortNr', { n: i + 1 }) : t('firmen.ort')}</legend>
          <div className="feld-reihe zweispaltig">
            <label className="feld"><span>{t('firmen.ortName')}</span><input required={d.orte.length > 1} maxLength={60} value={o.name} onChange={(e) => setzeOrt(i, { name: e.target.value })} /></label>
            <label className="feld"><span>{t('firmen.ortZeit')}</span><input type="time" required value={zweistellig(o.zeit)} onChange={(e) => setzeOrt(i, { zeit: e.target.value })} /></label>
          </div>
          <label className="feld"><span>{t('eintragen.strasse')}</span><input required minLength={2} maxLength={80} value={o.strasse} onChange={(e) => setzeOrt(i, { strasse: e.target.value })} /></label>
          <div className="feld-reihe adresse-klein">
            <label className="feld"><span>{t('eintragen.hausnummer')}</span><input required maxLength={15} value={o.hausnummer} onChange={(e) => setzeOrt(i, { hausnummer: e.target.value })} /></label>
            <label className="feld"><span>{t('eintragen.stock')}</span><input maxLength={20} value={o.stock} onChange={(e) => setzeOrt(i, { stock: e.target.value })} /></label>
            <label className="feld"><span>{t('eintragen.plz')}</span><input required minLength={3} maxLength={10} inputMode="numeric" value={o.plz} onChange={(e) => setzeOrt(i, { plz: e.target.value })} /></label>
          </div>
          <label className="feld"><span>{t('firmen.ortHinweis')}</span><input maxLength={200} value={o.hinweis} onChange={(e) => setzeOrt(i, { hinweis: e.target.value })} /></label>
          {d.orte.length > 1 && <p><button type="button" className="link-knopf gefahr" onClick={() => setze('orte', d.orte.filter((_, j) => j !== i))}>{t('firmen.ortWeg')}</button></p>}
        </fieldset>
      ))}
      {d.orte.length < MAX_ORTE && <p><button type="button" className="knopf klein leise" onClick={() => setze('orte', [...d.orte, leererOrt()])}>{t('firmen.ortDazu')}</button></p>}

      <h4>{t('firmen.wann')}</h4>
      <div className="tage-auswahl" role="group" aria-label={t('firmen.liefertage')}>
        {WOCHE.map((w) => (
          <label key={w} className="ankreuzen">
            <input type="checkbox" checked={d.liefertage.includes(w)} onChange={(e) => setze('liefertage', e.target.checked ? [...d.liefertage, w] : d.liefertage.filter((x) => x !== w))} />
            <Haken an={d.liefertage.includes(w)} />
            <span>{wochentagKurz(tagMit(w), loc)}</span>
          </label>
        ))}
      </div>
      <div className="feld-reihe zweispaltig">
        <label className="feld">
          <span>{t('firmen.schluss')}</span>
          <select value={d.bestellschluss.tageVorher} onChange={(e) => setze('bestellschluss', { ...d.bestellschluss, tageVorher: Number(e.target.value) })}>
            {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{t('firmen.tageVorher', { count: n })}</option>)}
          </select>
        </label>
        <label className="feld"><span>{t('firmen.um')}</span><input type="time" required value={zweistellig(d.bestellschluss.uhrzeit)} onChange={(e) => setze('bestellschluss', { ...d.bestellschluss, uhrzeit: e.target.value })} /></label>
      </div>
      <p className="feld-hilfe">{t('firmen.wannHilfe')}</p>

      <h4>{t('firmen.preise')}</h4>
      <p className="feld-hilfe">{t('firmen.preiseHilfe')}</p>
      {sortiment.length === 0 ? <p className="fehlermeldung">{t('firmen.keinSortiment')}</p> : (
        <>
          <div className="knopf-reihe firmen-rabatt">
            <label className="feld"><span>{t('firmen.rabatt')}</span><input inputMode="decimal" placeholder="0" value={rabatt} onChange={(e) => setRabatt(e.target.value)} /></label>
            <button type="button" className="knopf klein leise" onClick={fuelle}>{t('firmen.fuellen')}</button>
          </div>
          <table className="firmen-preise">
            <thead><tr><th>{t('bestellungen.produktion.gebaeck')}</th><th>{t('firmen.preis')}</th><th>{t('firmen.hoechstens')}</th></tr></thead>
            <tbody>
              {sortiment.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}<small className="feld-hilfe">{t(p.nurFirmen ? 'firmen.listenpreis' : 'firmen.zettelpreis', { preis: euro(p.preis, loc) })}{!p.aktiv && ` · ${t('firmen.nichtAmZettel')}`}</small></td>
                  <td><input aria-label={t('firmen.preisVon', { name: p.name })} inputMode="decimal" placeholder="–" value={preise[p.id]?.preis ?? ''} onChange={(e) => setzePreis(p.id, { preis: e.target.value })} /></td>
                  <td><input aria-label={t('firmen.hoechstensVon', { name: p.name })} type="number" min={1} step={1} placeholder="∞" value={preise[p.id]?.hoechstens ?? ''} onChange={(e) => setzePreis(p.id, { hoechstens: e.target.value })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <label className="ankreuzen">
        <input type="checkbox" checked={d.aktiv} onChange={(e) => setze('aktiv', e.target.checked)} />
        <Haken an={d.aktiv} />
        <span>{t('firmen.aktiv')}</span>
      </label>
      {!firma && (
        <label className="ankreuzen">
          <input type="checkbox" checked={senden} onChange={(e) => setSenden(e.target.checked)} />
          <Haken an={senden} />
          <span>{t('firmen.senden')}</span>
        </label>
      )}
      <FirmenFehler code={fehler} />
      <div className="knopf-reihe">
        <button type="submit" className="knopf" disabled={laeuft}>{t(firma ? 'firmen.speichern' : 'firmen.anlegen')}</button>
        <button type="button" className="link-knopf" onClick={abbrechen}>{t('eintragen.abbrechen')}</button>
      </div>
    </form>
  )
}
