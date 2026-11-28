import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Gebaeck } from '../components/Gebaeck'
import { Haken } from '../components/Kreis'
import { useLocale } from '../i18n/useFormat'
import { Fehler } from '../konto/Fehler'
import { euro } from '../shared/format'
import { fehlerCode } from '../services/konto'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import { ladeProdukte, loescheProdukt, speichereProdukt, tauscheReihenfolge, type GespeichertesProdukt } from '../services/sortiment'
import { MAX_PRODUKTE, preisAus, pruefeProdukt, type ProduktDaten } from '../shared/pruefen'
import { ALLERGENE, FORMEN, type Allergen } from '../shared/typen'

interface Props {
  b: VerwalteteBaeckerei
  aendere: (teil: Partial<VerwalteteBaeckerei>) => void
}

const LEER: ProduktDaten = { name: '', notiz: '', preis: 0, form: 'semmel', kontingent: 50, allergene: ['A'], reihenfolge: 0, aktiv: true }

export function Sortiment({ b, aendere }: Props) {
  const { t } = useTranslation('verwaltung')
  const loc = useLocale()
  const [liste, setListe] = useState<GespeichertesProdukt[] | null>(null)
  const [offen, setOffen] = useState<string | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const [gespeichert, setGespeichert] = useState(false)

  const laden = async () => {
    const p = await ladeProdukte(b.id)
    setListe(p)
    aendere({ produktAnzahl: p.filter((x) => x.aktiv).length })
  }

  useEffect(() => {
    laden().catch((f) => setFehler(fehlerCode(f)))
    // Nur beim Öffnen und beim Wechsel der Bäckerei; danach lädt jede Änderung selbst neu.
  }, [b.id])

  const nachAenderung = async (aktion: () => Promise<unknown>) => {
    setFehler(null)
    setGespeichert(false)
    try {
      await aktion()
      await laden()
      setOffen(null)
      setGespeichert(true)
    } catch (f) {
      setFehler(fehlerCode(f))
      throw f
    }
  }

  if (!liste) return <section className="verwaltung-abschnitt erster"><p className="hand kuli">…</p><Fehler code={fehler} /></section>

  const naechsteReihenfolge = liste.reduce((m, p) => Math.max(m, p.reihenfolge), 0) + 1

  return (
    <section className="verwaltung-abschnitt erster">
      <h2>{t('sortiment.titel')}</h2>
      <p className="feld-hilfe">{t('sortiment.text')}</p>
      {liste.length === 0 && offen !== 'neu' && <p className="hand kuli">{t('sortiment.leer')}</p>}

      <ol className="sortiment-liste">
        {liste.map((p, i) => (
          <li key={p.id} className={p.aktiv ? '' : 'pausiert'}>
            {offen === p.id ? (
              <ProduktEditor
                start={p}
                speichern={(d) => nachAenderung(() => speichereProdukt(b.id, p.id, d))}
                loeschen={() => nachAenderung(() => loescheProdukt(b.id, p.id))}
                abbrechen={() => setOffen(null)}
              />
            ) : (
              <div className="sortiment-zeile">
                <Gebaeck form={p.form} className="zeile-bild" />
                <div className="zeile-text">
                  <span className="zeile-name">{p.name} {!p.aktiv && <span className="abzeichen">{t('sortiment.pausiert')}</span>}</span>
                  <span className="zeile-notiz">{p.notiz}</span>
                  <span className="zeile-rest">{euro(p.preis, loc)} · {t('sortiment.proTag', { n: p.kontingent })} · {p.allergene.join(' ')}</span>
                </div>
                <div className="sortiment-aktionen">
                  <button type="button" className="knopf klein leise" aria-label={t('sortiment.hoch', { name: p.name })} disabled={i === 0}
                    onClick={() => nachAenderung(() => tauscheReihenfolge(b.id, p, liste[i - 1])).catch(() => {})}>↑</button>
                  <button type="button" className="knopf klein leise" aria-label={t('sortiment.runter', { name: p.name })} disabled={i === liste.length - 1}
                    onClick={() => nachAenderung(() => tauscheReihenfolge(b.id, p, liste[i + 1])).catch(() => {})}>↓</button>
                  <button type="button" className="knopf klein" onClick={() => { setOffen(p.id); setGespeichert(false) }}>{t('sortiment.bearbeiten')}</button>
                </div>
              </div>
            )}
          </li>
        ))}
        {offen === 'neu' && (
          <li>
            <ProduktEditor
              start={{ ...LEER, reihenfolge: naechsteReihenfolge }}
              speichern={(d) => nachAenderung(() => speichereProdukt(b.id, null, d))}
              abbrechen={() => setOffen(null)}
            />
          </li>
        )}
      </ol>

      <Fehler code={fehler} />
      {gespeichert && <p className="erfolg" role="status">{t('gespeichert')}</p>}
      {offen === null && (
        liste.length >= MAX_PRODUKTE
          ? <p className="feld-hilfe">{t('sortiment.voll', { max: MAX_PRODUKTE })}</p>
          : <button type="button" className="knopf" onClick={() => { setOffen('neu'); setGespeichert(false) }}>{t('sortiment.neu')}</button>
      )}
    </section>
  )
}

interface EditorProps {
  start: ProduktDaten
  speichern: (d: ProduktDaten) => Promise<unknown>
  loeschen?: () => Promise<unknown>
  abbrechen: () => void
}

function ProduktEditor({ start, speichern, loeschen, abbrechen }: EditorProps) {
  const { t } = useTranslation('verwaltung')
  const { t: tc } = useTranslation('common')
  const [d, setD] = useState<ProduktDaten>(start)
  // Preis und Menge als Text, damit „0,6“ beim Tippen nicht springt.
  const [preis, setPreis] = useState(start.name ? start.preis.toFixed(2).replace('.', ',') : '')
  const [kontingent, setKontingent] = useState(String(start.kontingent))
  const [fehler, setFehler] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const setze = <K extends keyof ProduktDaten>(k: K, v: ProduktDaten[K]) => setD((alt) => ({ ...alt, [k]: v }))
  const umschalten = (a: Allergen) => setze('allergene', d.allergene.includes(a) ? d.allergene.filter((x) => x !== a) : [...d.allergene, a])

  const absenden = async (e: FormEvent) => {
    e.preventDefault()
    const fertig: ProduktDaten = { ...d, name: d.name.trim(), notiz: d.notiz.trim(), preis: preisAus(preis), kontingent: Number(kontingent) }
    const feld = pruefeProdukt(fertig)
    if (feld) return setFehler(t(`sortiment.fehler.${feld}`))
    setFehler(null)
    setLaeuft(true)
    try { await speichern(fertig) } catch { setLaeuft(false) }
  }

  return (
    <form className="produkt-editor" onSubmit={absenden}>
      <div className="feld-reihe zweispaltig">
        <label className="feld">
          <span>{t('sortiment.name')}</span>
          <input required maxLength={60} value={d.name} onChange={(e) => setze('name', e.target.value)} autoFocus />
        </label>
        <label className="feld">
          <span>{t('sortiment.notiz')}</span>
          <input maxLength={120} value={d.notiz} onChange={(e) => setze('notiz', e.target.value)} placeholder={t('sortiment.notizBeispiel')} />
        </label>
      </div>
      <div className="feld-reihe zweispaltig">
        <label className="feld">
          <span>{t('sortiment.preis')}</span>
          <input required inputMode="decimal" value={preis} onChange={(e) => setPreis(e.target.value)} placeholder="0,60" />
        </label>
        <label className="feld">
          <span>{t('sortiment.kontingent')}</span>
          <input required type="number" min={0} max={10000} step={1} inputMode="numeric" value={kontingent} onChange={(e) => setKontingent(e.target.value)} />
        </label>
      </div>

      <fieldset className="kreis-gruppe">
        <legend>{t('sortiment.form')}</legend>
        <div className="form-auswahl">
          {FORMEN.map((f) => (
            <label key={f} className={`form-option ${d.form === f ? 'gewaehlt' : ''}`}>
              <input type="radio" name="form" checked={d.form === f} onChange={() => setze('form', f)} />
              <Gebaeck form={f} />
              <span>{t(`sortiment.formen.${f}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="kreis-gruppe">
        <legend>{t('sortiment.allergene')} <em>{t('sortiment.allergeneHilfe')}</em></legend>
        <div className="allergen-auswahl">
          {ALLERGENE.map((a) => (
            <label key={a} className="ankreuzen">
              <input type="checkbox" checked={d.allergene.includes(a)} onChange={() => umschalten(a)} />
              <Haken an={d.allergene.includes(a)} />
              <span><strong>{a}</strong> {tc(`allergene.${a}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="ankreuzen">
        <input type="checkbox" checked={d.aktiv} onChange={(e) => setze('aktiv', e.target.checked)} />
        <Haken an={d.aktiv} />
        <span>{t('sortiment.aktiv')}</span>
      </label>

      {fehler && <p className="fehlermeldung" role="alert">{fehler}</p>}
      <div className="knopf-reihe">
        <button type="submit" className="knopf" disabled={laeuft}>{t('sortiment.speichern')}</button>
        <button type="button" className="link-knopf" onClick={abbrechen}>{t('sortiment.abbrechen')}</button>
        {loeschen && (
          <button
            type="button"
            className="link-knopf gefahr"
            onClick={() => { if (window.confirm(t('sortiment.loeschenFrage', { name: start.name }))) { setLaeuft(true); loeschen().catch(() => setLaeuft(false)) } }}
          >
            {t('sortiment.loeschen')}
          </button>
        )}
      </div>
    </form>
  )
}
