import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useParams } from 'react-router'
import { DauerFormular, DauerPlanListe } from '../components/DauerFormular'
import { Seitenblatt } from '../components/Seitenblatt'
import { useLocale } from '../i18n/useLocale'
import { gemerkterZugang, merkeZugang, vergissZugang } from '../lib/firmenZugang'
import { linkSchluessel } from '../lib/linkSchluessel'
import { ladeBaeckereiSeite } from '../services/baeckereien'
import { fehlerCode } from '../services/fehlergrund'
import { firmaAnsehen, firmaBestellen, firmaDauer } from '../services/firmen'
import { hatPlan } from '../shared/dauer'
import { MAX_MENGE_FIRMA, type FirmenAnsicht, type FirmenBestellung, type FirmenProdukt } from '../shared/firma'
import { datumKurz, datumLang, euro, uhr } from '../shared/format'
import type { BaeckereiSeite, Warenkorb } from '../shared/typen'
import { ausSchluessel, ausWandText } from '../shared/zeit'
import { istNichtGefunden, LadeFehler } from './LadeFehler'

/** So viele Karten zeigt die Liste gleich; mit Dauerbestellung stehen dort schnell Dutzende. */
const LISTE_KURZ = 6

const schlussText = (s: string, loc: string) => { const d = ausWandText(s); return d ? `${datumKurz(d, loc)} ${uhr(d, loc)}` : '' }
const tagText = (s: string, loc: string) => { const d = ausSchluessel(s); return d ? datumLang(d, loc) : s }
const korbAus = (b: FirmenBestellung | undefined): Warenkorb => Object.fromEntries((b?.positionen ?? []).map((p) => [p.id, p.menge]))

/** /b2b: Wer den Link auf diesem Gerät schon benutzt hat, kommt gleich zum Bestellblatt; alle anderen erfahren, wie es geht. */
export function FirmenEingang({ slug }: { slug: string }) {
  const zugang = gemerkterZugang(slug)
  return zugang ? <Navigate to={`/b2b/${zugang.id}`} replace /> : <OhneZugang slug={slug} />
}

/** Ohne gültigen Link: was das hier ist und bei wem man sich meldet. Kein Formular – Firmen legt die Bäckerei an. */
function OhneZugang({ slug, ungueltig }: { slug: string; ungueltig?: boolean }) {
  const { t } = useTranslation('firma')
  const [b, setB] = useState<BaeckereiSeite | null>(null)
  useEffect(() => {
    let aktiv = true
    // Ohne die Seite fehlt nur der Kontakt; der Text hilft trotzdem weiter.
    ladeBaeckereiSeite(slug).then((s) => { if (aktiv) setB(s) }).catch((f: unknown) => console.warn('Kontakt der Bäckerei nicht geladen', f))
    return () => { aktiv = false }
  }, [slug])
  useEffect(() => { document.title = `${t('titel')}${b ? ` · ${b.name}` : ''}` }, [t, b])
  return (
    <Seitenblatt kopf={b ? <p className="formular-konto"><strong>{b.name}</strong></p> : null}>
      <div className="formular-inhalt">
        <h1>{t('titel')}</h1>
        {ungueltig && <p className="fehlermeldung" role="alert">{t('ohne.ungueltig')}</p>}
        <p>{t('ohne.text')}</p>
        <p>{t('ohne.neu')}</p>
        <Kontakt telefon={b?.kontakt?.telefon} email={b?.kontakt?.email} />
        <Fuss />
      </div>
    </Seitenblatt>
  )
}

function Kontakt({ telefon, email }: { telefon?: string; email?: string }) {
  if (!telefon && !email) return null
  return (
    <p>
      {telefon && <a href={`tel:${telefon.replace(/\s/g, '')}`}>{telefon}</a>}
      {telefon && email && ' · '}
      {email && <a href={`mailto:${email}`}>{email}</a>}
    </p>
  )
}

function Fuss() {
  const { t } = useTranslation('shop')
  return (
    <p className="kleingedruckt">
      <Link to="/impressum">{t('impressum.link')}</Link> · <Link to="/datenschutz">{t('fuss.datenschutz')}</Link> · <Link to="/">{t('bestellung.zumZettel')}</Link>
    </p>
  )
}

/**
 * Das Bestellblatt einer Firma hinter ihrem geheimen Link (/b2b/<id>?k=…): Ort und Liefertag wählen, Mengen
 * eintragen, absenden. Für jeden Ort und Tag gibt es genau eine Bestellung – steht schon eine da, wird sie geändert.
 */
export default function FirmenSeite({ slug }: { slug: string }) {
  const { id = '' } = useParams()
  // Ein anderer Link im selben Tab ist eine andere Firma: alles von vorn.
  return <Blatt key={id} slug={slug} id={id} />
}

function Blatt({ slug, id }: { slug: string; id: string }) {
  const { t } = useTranslation('firma')
  const loc = useLocale()
  const [schluessel] = useState(() => {
    const ausLink = linkSchluessel('firma', id)
    const gemerkt = gemerkterZugang(slug)
    return ausLink || (gemerkt?.id === id ? gemerkt.schluessel : '')
  })
  const [a, setA] = useState<FirmenAnsicht | null | undefined>(undefined)
  const [ladeFehler, setLadeFehler] = useState(false)
  const [ortId, setOrtId] = useState('')
  const [tag, setTag] = useState('')
  const [meldung, setMeldung] = useState<string | null>(null)
  const [dauerOffen, setDauerOffen] = useState(false)
  const [dauerMeldung, setDauerMeldung] = useState<string | null>(null)
  const [alle, setAlle] = useState(false)

  const laden = async () => {
    setLadeFehler(false)
    try {
      const neu = await firmaAnsehen({ id, schluessel })
      merkeZugang(slug, { id, schluessel })
      setA(neu)
    } catch (f) {
      if (!istNichtGefunden(f)) { setLadeFehler(true); return }
      // Der gemerkte Zugang gilt nicht mehr (neuer Link, Firma gelöscht): nicht bei jedem Öffnen wieder damit scheitern.
      if (gemerkterZugang(slug)?.schluessel === schluessel) vergissZugang(slug)
      setA(null)
    }
  }
  // Nur beim Öffnen; nach dem Absenden lädt das Formular selbst neu.
  useEffect(() => { laden() }, [id, schluessel])
  useEffect(() => { if (a) document.title = `${t('titel')} · ${a.baeckereiName}` }, [t, a])

  if (ladeFehler && !a) return <LadeFehler nochmal={laden} />
  if (a === undefined) return <Seitenblatt><p className="hand kuli" role="status">{t('laedt')}</p></Seitenblatt>
  if (a === null) return <OhneZugang slug={slug} ungueltig />

  const ort = a.orte.find((o) => o.id === ortId) ?? a.orte[0]
  const liefertag = a.tage.find((x) => x.tag === tag) ?? a.tage[0]
  const bestelltFuer = (x: string, o = ort?.id) => a.bestellungen.find((b) => b.ort === o && b.liefertag === x)
  const offen = (b: FirmenBestellung | undefined) => !!b && b.status !== 'storniert'

  return (
    <Seitenblatt breit kopf={<p className="formular-konto"><strong>{a.baeckereiName}</strong><br />{a.name}</p>}>
      <div className="formular-inhalt firmen-blatt">
        <h1>{t('ueberschrift')}</h1>
        {a.zustand !== 'offen' && <p className="fehlermeldung" role="status">{t(`zustand.${a.zustand}`)}</p>}
        {a.zustand === 'offen' && (a.produkte.length === 0 || !liefertag || !ort) && <p className="feld-hilfe">{t(a.produkte.length === 0 ? 'keineProdukte' : 'keineTage')}</p>}

        {a.zustand === 'offen' && a.produkte.length > 0 && liefertag && ort && (
          <>
            {a.orte.length > 1 && (
              <div>
                <h2 className="firmen-wahl">{t('ort')}</h2>
                <div className="chips" role="group" aria-label={t('ort')}>
                  {a.orte.map((o) => (
                    <button key={o.id} type="button" className={o.id === ort.id ? 'aktiv' : ''} aria-pressed={o.id === ort.id} onClick={() => { setOrtId(o.id); setMeldung(null) }}>{o.name}</button>
                  ))}
                </div>
              </div>
            )}
            <p className="feld-hilfe">{t('adresse', { adresse: `${ort.strasse} ${ort.hausnummer}${ort.stock && `/${ort.stock}`}, ${ort.plz}`, zeit: ort.zeit })}</p>
            <div>
              <h2 className="firmen-wahl">{t('tag')}</h2>
              <div className="chips" role="group" aria-label={t('tag')}>
                {a.tage.map((x) => {
                  const da = offen(bestelltFuer(x.tag))
                  return (
                    <button key={x.tag} type="button" className={x.tag === liefertag.tag ? 'aktiv' : ''} aria-pressed={x.tag === liefertag.tag} onClick={() => { setTag(x.tag); setMeldung(null) }}>
                      {datumKurz(ausSchluessel(x.tag)!, loc)}{da && <> ✓<span className="nur-vorlesen"> {t('bestellt')}</span></>}
                    </button>
                  )
                })}
              </div>
            </div>
            <Mengen
              // Anderer Ort oder Tag, oder inzwischen anders bestellt: Das Formular fängt mit dem an, was der Server kennt.
              key={`${ort.id}:${liefertag.tag}:${JSON.stringify(bestelltFuer(liefertag.tag) ?? null)}`}
              a={a} ort={ort.id} liefertag={liefertag} bisher={bestelltFuer(liefertag.tag)}
              vorlage={a.bestellungen.filter((b) => b.ort === ort.id && b.liefertag !== liefertag.tag && offen(b)).sort((x, y) => y.liefertag.localeCompare(x.liefertag))[0]}
              absenden={async (korb, hinweis) => {
                const e = await firmaBestellen(id, schluessel, { ort: ort.id, liefertag: liefertag.tag, korb, hinweis })
                setMeldung(t(`erfolg.${e.art}`, { tag: tagText(liefertag.tag, loc) }))
                await laden()
              }}
            />
          </>
        )}
        {meldung && <p className="erfolg" role="status">{meldung}</p>}

        {(hatPlan(a.dauer.plan) || (a.zustand === 'offen' && a.produkte.length > 0)) && (
          <section>
            <h2>{t('dauer.titel')}</h2>
            {dauerOffen && a.zustand === 'offen' ? (
              <DauerFormular
                orte={a.orte} liefertage={a.liefertage} dauer={a.dauer}
                produkte={[...a.produkte, ...a.fehlend.map((p) => ({ ...p, hoechstens: null, weg: true }))]}
                speichern={async (plan, pause) => {
                  const e = await firmaDauer(id, schluessel, { plan, pause })
                  setDauerMeldung(t(`dauer.erfolg.${e.art}`))
                  setMeldung(null)
                  await laden()
                  setDauerOffen(false)
                }}
                abbrechen={() => setDauerOffen(false)}
              />
            ) : (
              <>
                {hatPlan(a.dauer.plan) ? <><DauerPlanListe dauer={a.dauer} orte={a.orte} />{a.zustand === 'offen' && <p className="feld-hilfe">{t('dauer.regel')}</p>}</> : <p>{t('dauer.keine')}</p>}
                {dauerMeldung && <p className="erfolg" role="status">{dauerMeldung}</p>}
                {a.zustand === 'offen' && (
                  <p><button type="button" className="knopf klein leise" onClick={() => { setDauerOffen(true); setDauerMeldung(null) }}>{t(hatPlan(a.dauer.plan) ? 'dauer.aendern' : 'dauer.anlegen')}</button></p>
                )}
              </>
            )}
          </section>
        )}

        {a.bestellungen.length > 0 && (
          <section>
            <h2>{t('bestellungen')}</h2>
            <ol className="bestell-liste">
              {(alle ? a.bestellungen : a.bestellungen.slice(0, LISTE_KURZ)).map((b) => (
                <li key={b.nummer + b.liefertag} className={`bestell-karte status-${b.status}`}>
                  <div className="bestell-kopf"><strong>{tagText(b.liefertag, loc)}</strong> · {t('ab', { zeit: b.zeit })} <span className="bestell-nr">{b.nummer}</span> <span className="abzeichen">{t(`status.${b.status}`)}</span></div>
                  <p>{b.wohin}</p>
                  <p>{b.positionen.map((p) => `${p.menge}× ${p.name}`).join(', ')}</p>
                  <p className="feld-hilfe">{euro(b.gesamt, loc)}{b.hinweis && ` · „${b.hinweis}“`}{b.ausDauer && ` · ${t('dauer.daraus')}`}</p>
                </li>
              ))}
            </ol>
            {!alle && a.bestellungen.length > LISTE_KURZ && <p><button type="button" className="link-knopf" onClick={() => setAlle(true)}>{t('alleZeigen', { count: a.bestellungen.length })}</button></p>}
          </section>
        )}

        <section>
          <h2>{t('fragen')}</h2>
          <p>{t('fragenText', { baeckerei: a.baeckereiName })}</p>
          <Kontakt telefon={a.kontakt?.telefon} email={a.kontakt?.email} />
          <p className="feld-hilfe">{t('gemerkt')}{' '}
            <button type="button" className="link-knopf" onClick={() => { vergissZugang(slug); window.sessionStorage.removeItem(`semmelpost:schluessel:firma:${id}`); setA(null) }}>{t('vergessen')}</button>
          </p>
          <Fuss />
        </section>
      </div>
    </Seitenblatt>
  )
}

function Mengen({ a, ort, liefertag, bisher, vorlage, absenden }: {
  a: FirmenAnsicht; ort: string; liefertag: FirmenAnsicht['tage'][number]; bisher: FirmenBestellung | undefined
  vorlage: FirmenBestellung | undefined; absenden: (korb: Warenkorb, hinweis: string) => Promise<void>
}) {
  const { t } = useTranslation('firma')
  const { t: tc } = useTranslation('common')
  const loc = useLocale()
  const alt = bisher?.status === 'neu' ? bisher : undefined
  const [korb, setKorb] = useState<Warenkorb>(() => korbAus(alt))
  const [hinweis, setHinweis] = useState(alt?.hinweis ?? '')
  const [fehler, setFehler] = useState<{ grund: string; produkte: string[] } | null>(null)
  const [laeuft, setLaeuft] = useState(false)

  if (bisher && (bisher.status === 'gepackt' || bisher.status === 'geliefert' || (bisher.status === 'storniert' && bisher.storniertVon === 'baeckerei'))) {
    return <p className="feld-hilfe" role="status">{t(bisher.status === 'storniert' ? 'abgesagt' : 'fix')}</p>
  }

  // Was bestellt ist, aber gerade nicht (mehr) auf der Preisliste steht, bleibt sichtbar: Der Server lässt es in der
  // bisherigen Menge drin, und ohne Zeile fiele es beim Ändern still weg.
  const weg: FirmenProdukt[] = (alt?.positionen ?? []).filter((p) => !a.produkte.some((x) => x.id === p.id))
    .map((p) => ({ id: p.id, name: p.name, notiz: t('nichtMehr'), preis: p.preis, hoechstens: p.menge, allergene: [] }))
  const zeilen = [...a.produkte, ...weg]
  const bestelltePreise = new Map(alt?.positionen.map((p) => [p.id, p.preis]))
  const preis = (p: FirmenProdukt) => Math.min(p.preis, bestelltePreise.get(p.id) ?? p.preis)
  // Was die anderen Orte an diesem Tag schon haben, zählt gegen die Höchstmenge.
  const woanders = (pid: string) => a.bestellungen
    .filter((b) => b.liefertag === liefertag.tag && b.ort !== ort && b.status !== 'storniert')
    .reduce((s, b) => s + (korbAus(b)[pid] ?? 0), 0)
  const hoechstens = (p: FirmenProdukt) => (p.hoechstens === null ? MAX_MENGE_FIRMA : Math.max(korbAus(alt)[p.id] ?? 0, p.hoechstens - woanders(p.id)))
  const summe = zeilen.reduce((s, p) => s + preis(p) * (korb[p.id] ?? 0), 0)
  const stueck = zeilen.reduce((s, p) => s + (korb[p.id] ?? 0), 0)
  const tag = tagText(liefertag.tag, loc)

  const los = async (k: Warenkorb) => {
    setFehler(null)
    setLaeuft(true)
    try {
      await absenden(k, hinweis)
    } catch (f) {
      const produkte = (f as { details?: { produkte?: unknown } })?.details?.produkte
      setFehler({ grund: fehlerCode(f), produkte: Array.isArray(produkte) ? produkte.map((p) => zeilen.find((z) => z.id === p)?.name ?? '').filter(Boolean) : [] })
    } finally {
      setLaeuft(false)
    }
  }
  const senden = (ev: FormEvent) => {
    ev.preventDefault()
    if (stueck === 0) { setFehler({ grund: 'korb-leer', produkte: [] }); return }
    los(korb)
  }

  return (
    <form className="eintragen firmen-mengen" onSubmit={senden}>
      <h2>{tag}</h2>
      <p className="feld-hilfe">{t('bis', { schluss: schlussText(liefertag.schluss, loc) })}</p>
      {alt?.ausDauer && <p className="feld-hilfe">{t('dauer.tag')}</p>}
      {!alt && vorlage && stueck === 0 && (
        <p><button type="button" className="knopf klein leise" onClick={() => setKorb(Object.fromEntries(Object.entries(korbAus(vorlage)).filter(([pid]) => a.produkte.some((p) => p.id === pid))))}>
          {t('uebernehmen', { tag: tagText(vorlage.liefertag, loc) })}
        </button></p>
      )}
      <ul className="eintragen-produkte">
        {zeilen.map((p) => (
          <li key={p.id}>
            <label htmlFor={`menge-${p.id}`}>
              {p.name} <small className="feld-hilfe">
                {t('preis', { preis: euro(preis(p), loc) })}{p.hoechstens !== null && ` · ${t('hoechstens', { n: hoechstens(p) })}`}
                {p.notiz && ` · ${p.notiz}`}{p.allergene.length > 0 && ` · ${p.allergene.map((x) => tc(`allergene.${x}`)).join(', ')}`}
              </small>
            </label>
            <input
              id={`menge-${p.id}`} type="number" min={0} max={hoechstens(p)} step={1} inputMode="numeric" placeholder="0" value={korb[p.id] ?? ''}
              onChange={(ev) => { const n = Math.floor(Number(ev.target.value)) || 0; setKorb((k) => { const { [p.id]: _alt, ...rest } = k; return n > 0 ? { ...rest, [p.id]: n } : rest }) }}
            />
          </li>
        ))}
      </ul>
      <label className="feld">
        <span>{t('notiz')}</span>
        <input maxLength={200} value={hinweis} onChange={(ev) => setHinweis(ev.target.value)} />
      </label>
      <p className="firmen-summe"><span>{t('summe', { count: stueck })}</span><strong>{euro(summe, loc)}</strong></p>
      <p className="feld-hilfe">{t('rechnung', { baeckerei: a.baeckereiName })}</p>
      {fehler && (
        <p className="fehlermeldung" role="alert">
          {t(`fehler.${fehler.grund}`, { defaultValue: t('fehler.unbekannt') })}{fehler.produkte.length > 0 && ` (${fehler.produkte.join(', ')})`}
        </p>
      )}
      <div className="knopf-reihe">
        <button type="submit" className="knopf" disabled={laeuft}>{alt ? t('speichern') : t('bestellen')}</button>
        {alt && <button type="button" className="link-knopf gefahr" disabled={laeuft} onClick={() => { if (window.confirm(t('stornierenFrage', { tag }))) los({}) }}>{t('stornieren')}</button>}
      </div>
    </form>
  )
}
