import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Haken } from '../components/Kreis'
import { useLocale } from '../i18n/useLocale'
import { leereLieferdaten, type Lieferdaten } from '../lib/lieferdaten'
import { ladeBaeckereiSeite } from '../services/baeckereien'
import { bestellungEintragen, ladeBelegung } from '../services/bestellungen'
import { fehlerCode } from '../services/fehlergrund'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import { LEERE_BELEGUNG, MAX_MENGE, type Belegung } from '../shared/bestellung'
import { datumKurz, euro, wochentag } from '../shared/format'
import { bestellschluss, eintragbareTage } from '../shared/liefertage'
import { summen } from '../shared/preise'
import type { BaeckereiSeite, Warenkorb } from '../shared/typen'
import { tagSchluessel, wandzeit } from '../shared/zeit'

interface Props {
  b: VerwalteteBaeckerei
  /** Nach dem Eintragen: welcher Liefertag ("2026-11-28") jetzt eine Bestellung mehr hat. */
  fertig: (tag: string) => void
  abbrechen: () => void
}

/**
 * Eine Bestellung für Kundschaft eintragen, die anruft oder im Geschäft bestellt. Sortiment und
 * Einstellungen kommen aus der veröffentlichten Seite – genau dagegen prüft die Function.
 */
export function Eintragen({ b, fertig, abbrechen }: Props) {
  const { t } = useTranslation('verwaltung')
  const loc = useLocale()
  const [seite, setSeite] = useState<BaeckereiSeite | null | 'fehler'>(null)
  const [tagText, setTagText] = useState('')
  const [beleg, setBeleg] = useState<Belegung>(LEERE_BELEGUNG)
  const [korb, setKorb] = useState<Warenkorb>({})
  const [daten, setDaten] = useState<Lieferdaten | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const [sendet, setSendet] = useState(false)

  useEffect(() => {
    let aktiv = true
    ladeBaeckereiSeite(b.slug)
      .then((s) => {
        if (!aktiv) return
        // Ohne veröffentlichte Seite gibt es nichts einzutragen – nicht ewig „lädt“ zeigen.
        setSeite(s ?? 'fehler')
        if (s) setDaten(leereLieferdaten(s.einstellungen))
      })
      .catch((f: unknown) => { console.warn('Öffentliche Seite nicht geladen', f); if (aktiv) setSeite('fehler') })
    return () => { aktiv = false }
  }, [b.slug])

  const e = seite && seite !== 'fehler' ? seite.einstellungen : null
  const tage = useMemo(() => (e ? eintragbareTage(wandzeit(new Date()), e) : []), [e])
  const tag = tage.find((d) => tagSchluessel(d) === tagText) ?? tage[0]

  useEffect(() => {
    if (!tag) return
    let aktiv = true
    ladeBelegung(b.id, tagSchluessel(tag)).then((x) => { if (aktiv) setBeleg(x) }).catch((f: unknown) => console.warn('Belegung nicht geladen', f))
    return () => { aktiv = false }
  }, [b.id, tag?.getTime()])

  if (seite === null) return <p className="hand kuli">…</p>
  if (seite === 'fehler' || !e || !daten) return <p className="fehlermeldung">{t('eintragen.keineSeite')}</p>
  if (seite.produkte.length === 0 || !tag) return <p className="feld-hilfe">{t('eintragen.keineTage')}</p>

  const setze = <K extends keyof Lieferdaten>(k: K, v: Lieferdaten[K]) => setDaten((d) => (d ? { ...d, [k]: v } : d))
  const menge = (id: string, n: number) => setKorb((k) => {
    const neu = { ...k }
    if (n > 0) neu[id] = Math.min(MAX_MENGE, n)
    else delete neu[id]
    return neu
  })
  const s = summen(korb, seite.produkte, e)
  const nachSchluss = wandzeit(new Date()).getTime() >= bestellschluss(tag, e).getTime()

  const absenden = async (ev: FormEvent) => {
    ev.preventDefault()
    if (s.stueck === 0) { setFehler('korb-leer'); return }
    setFehler(null)
    setSendet(true)
    try {
      await bestellungEintragen({ baeckereiId: b.id, liefertag: tagSchluessel(tag), korb, daten: { ...daten, erinnern: daten.erinnern && !!daten.email.trim() }, sprache: seite.sprache })
      fertig(tagSchluessel(tag))
    } catch (f) {
      setFehler(fehlerCode(f))
      // Nach „zu wenig“ oder „voll“ die Restmengen neu holen.
      ladeBelegung(b.id, tagSchluessel(tag)).then(setBeleg).catch((f: unknown) => console.warn('Belegung nicht geladen', f))
    } finally {
      setSendet(false)
    }
  }

  return (
    <form className="eintragen" onSubmit={absenden}>
      <h3>{t('eintragen.titel')}</h3>
      <p className="feld-hilfe">{t('eintragen.text')}</p>

      <label className="feld">
        <span>{t('eintragen.tag')}</span>
        <select value={tagSchluessel(tag)} onChange={(ev) => setTagText(ev.target.value)}>
          {tage.map((d) => <option key={d.getTime()} value={tagSchluessel(d)}>{datumKurz(d, loc)}</option>)}
        </select>
        {nachSchluss && <small className="feld-hilfe">{t('eintragen.nachSchluss')}</small>}
      </label>

      <fieldset className="kreis-gruppe">
        <legend>{t('eintragen.gebaeck')}</legend>
        <ul className="eintragen-produkte">
          {seite.produkte.map((p) => {
            const rest = Math.max(0, p.kontingent - (beleg.stueck[p.id] ?? 0))
            return (
              <li key={p.id}>
                <label htmlFor={`eintrag-${p.id}`}>{p.name} <small className="feld-hilfe">{euro(p.preis, loc)} · {t('eintragen.rest', { n: rest })}</small></label>
                <input
                  id={`eintrag-${p.id}`} type="number" min={0} max={Math.min(MAX_MENGE, rest)} step={1} inputMode="numeric"
                  value={korb[p.id] ?? ''} placeholder="0" onChange={(ev) => menge(p.id, Number(ev.target.value) || 0)}
                />
              </li>
            )
          })}
        </ul>
        <p className="feld-hilfe">{t('eintragen.summe', { count: s.stueck, betrag: euro(s.gesamt, loc) })}</p>
      </fieldset>

      <div className="feld-reihe zweispaltig">
        <label className="feld"><span>{t('eintragen.name')}</span><input required maxLength={80} value={daten.name} onChange={(ev) => setze('name', ev.target.value)} /></label>
        <label className="feld"><span>{t('eintragen.telefon')}</span><input type="tel" maxLength={40} value={daten.telefon} onChange={(ev) => setze('telefon', ev.target.value)} /></label>
      </div>
      <label className="feld">
        <span>{t('eintragen.email')}</span>
        <input type="email" maxLength={120} value={daten.email} onChange={(ev) => setze('email', ev.target.value)} />
        <small className="feld-hilfe">{t('eintragen.emailHilfe')}</small>
      </label>
      <label className="feld"><span>{t('eintragen.strasse')}</span><input required maxLength={80} value={daten.strasse} onChange={(ev) => setze('strasse', ev.target.value)} /></label>
      <div className="feld-reihe adresse-klein">
        <label className="feld"><span>{t('eintragen.hausnummer')}</span><input required maxLength={15} value={daten.hausnummer} onChange={(ev) => setze('hausnummer', ev.target.value)} /></label>
        <label className="feld"><span>{t('eintragen.stock')}</span><input maxLength={20} value={daten.stock} onChange={(ev) => setze('stock', ev.target.value)} /></label>
        <label className="feld"><span>{t('eintragen.plz')}</span><input required maxLength={10} inputMode="numeric" value={daten.plz} onChange={(ev) => setze('plz', ev.target.value)} /></label>
      </div>
      <div className="feld-reihe zweispaltig">
        <label className="feld">
          <span>{t('eintragen.zeit')}</span>
          <select value={daten.zeit} onChange={(ev) => setze('zeit', ev.target.value)}>
            {e.zeitfenster.map((z) => <option key={z} value={z}>{t('eintragen.ab', { zeit: z })}</option>)}
          </select>
        </label>
        <label className="feld">
          <span>{t('eintragen.zahlung')}</span>
          <select value={daten.zahlung} onChange={(ev) => setze('zahlung', ev.target.value as Lieferdaten['zahlung'])}>
            <option value="bar">{t('bestellungen.zahlung.bar')}</option>
            {e.kartenzahlung && <option value="karte">{t('bestellungen.zahlung.karte')}</option>}
          </select>
        </label>
      </div>
      <label className="feld">
        <span>{t('eintragen.hinweis')}</span>
        <input maxLength={200} value={daten.hinweis} onChange={(ev) => setze('hinweis', ev.target.value)} />
      </label>
      <label className="ankreuzen">
        <input type="checkbox" checked={daten.abo} onChange={(ev) => setze('abo', ev.target.checked)} />
        <Haken an={daten.abo} />
        <span>{t('eintragen.abo', { wochentag: wochentag(tag, loc) })}</span>
      </label>
      {daten.email.trim() && (
        <label className="ankreuzen">
          <input type="checkbox" checked={daten.erinnern} onChange={(ev) => setze('erinnern', ev.target.checked)} />
          <Haken an={daten.erinnern} />
          <span>{t('eintragen.erinnern')}</span>
        </label>
      )}

      {fehler && <p className="fehlermeldung" role="alert">{t(`eintragen.fehler.${fehler}`, { defaultValue: t('eintragen.fehler.unbekannt') })}</p>}
      <div className="knopf-reihe">
        <button type="submit" className="knopf" disabled={sendet}>{t('eintragen.speichern')}</button>
        <button type="button" className="link-knopf" onClick={abbrechen}>{t('eintragen.abbrechen')}</button>
      </div>
    </form>
  )
}
