import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Gebaeck } from '../components/Gebaeck'
import { useFokusNachWechsel } from '../lib/fokus'
import { Haken } from '../components/Kreis'
import { useLocale } from '../i18n/useLocale'
import { Fehler } from '../components/Fehler'
import { betragFeld, euro } from '../shared/format'
import { fehlerCode } from '../services/fehlergrund'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import { ladeProdukte, legeProdukteAn, loescheProdukt, loescheProdukte, setzeAktiv, speichereProdukt, tauscheReihenfolge, type GespeichertesProdukt } from '../services/sortiment'
import { ausVorlage, schonDa, SORTIMENT_VORLAGE } from '../shared/sortimentVorlage'
import { MAX_PRODUKTE, preisAus, pruefeProdukt, type ProduktDaten } from '../shared/pruefen'
import { ALLERGENE, FORMEN, type Allergen } from '../shared/typen'

interface Props {
  b: VerwalteteBaeckerei
  aendere: (teil: Partial<VerwalteteBaeckerei>) => void
}

const LEER: ProduktDaten = { name: '', notiz: '', preis: 0, form: 'semmel', kontingent: 50, allergene: ['A'], reihenfolge: 0, aktiv: true, nurFirmen: false }

export function Sortiment({ b, aendere }: Props) {
  const { t } = useTranslation('verwaltung')
  const loc = useLocale()
  const [liste, setListe] = useState<GespeichertesProdukt[] | null>(null)
  const [offen, setOffen] = useState<string | null>(null)
  // Geht der Editor zu, zurück auf „Bearbeiten“ des Produkts (bzw. „Neues Gebäck“); geht er auf, zu seinem ersten Feld.
  const zuletzt = useRef<string | null>(null)
  useFokusNachWechsel(offen, () => {
    const vorher = zuletzt.current
    zuletzt.current = offen
    if (offen !== null) return '.produkt-editor input'
    return vorher && vorher !== 'neu' ? `[data-bearbeiten="${CSS.escape(vorher)}"]` : '[data-bearbeiten="neu"]'
  })
  const [fehler, setFehler] = useState<string | null>(null)
  const [gespeichert, setGespeichert] = useState(false)
  const [vorlage, setVorlage] = useState(false)
  // Angekreuzte Gebäcke für „Freigeben“, „Pausieren“ und „Löschen“ am Ende der Liste.
  const [auswahl, setAuswahl] = useState<Set<string>>(new Set())
  const [geprueft, setGeprueft] = useState(false)
  const [arbeitet, setArbeitet] = useState(false)

  const laden = async () => {
    const p = await ladeProdukte(b.id)
    setListe(p)
    // Was es nicht mehr gibt, bleibt nicht angekreuzt.
    setAuswahl((alt) => new Set([...alt].filter((id) => p.some((x) => x.id === id))))
    // Gezählt wird, was auf dem Zettel steht: Mit Gebäck nur für Firmen allein wäre er leer.
    aendere({ produktAnzahl: p.filter((x) => x.aktiv && !x.nurFirmen).length })
    return p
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
      const neu = await laden()
      setOffen(null)
      setGespeichert(true)
      return neu
    } catch (f) {
      setFehler(fehlerCode(f))
      throw f
    }
  }

  if (!liste) return <section className="verwaltung-abschnitt erster"><p className="hand kuli">…</p><Fehler code={fehler} /></section>

  const naechsteReihenfolge = liste.reduce((m, p) => Math.max(m, p.reihenfolge), 0) + 1
  const gewaehlt = liste.filter((p) => auswahl.has(p.id))
  const allePausiert = liste.filter((p) => !p.aktiv)
  const umschaltenAuswahl = (id: string) => {
    setGeprueft(false)
    setAuswahl((alt) => {
      const neu = new Set(alt)
      if (neu.has(id)) neu.delete(id)
      else neu.add(id)
      return neu
    })
  }
  const alleAnkreuzen = (an: boolean) => { setGeprueft(false); setAuswahl(an ? new Set(liste.map((p) => p.id)) : new Set()) }
  // Eine Sammelaktion: danach ist nichts mehr angekreuzt, das Häkchen „Allergene geprüft“ wieder leer.
  const sammel = async (aktion: () => Promise<unknown>) => {
    setArbeitet(true)
    try {
      await nachAenderung(aktion)
      setAuswahl(new Set())
      setGeprueft(false)
    } catch { /* der Fehler steht schon in der Anzeige */ } finally { setArbeitet(false) }
  }

  return (
    <section className="verwaltung-abschnitt erster">
      <h2>{t('sortiment.titel')}</h2>
      <p className="feld-hilfe">{t('sortiment.text')}</p>
      {liste.length === 0 && offen !== 'neu' && <p className="hand kuli">{t('sortiment.leer')}</p>}
      {allePausiert.length > 0 && (
        <p className="sortiment-hinweis" role="status">{t('sortiment.pausiertHinweis', { count: allePausiert.length })}</p>
      )}
      {liste.length > 0 && (
        <label className="ankreuzen sortiment-alle">
          <input type="checkbox" checked={gewaehlt.length === liste.length} onChange={(e) => alleAnkreuzen(e.target.checked)} />
          <Haken an={gewaehlt.length === liste.length} />
          <span>{t('sortiment.alleAuswaehlen')}</span>
        </label>
      )}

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
                <label className="ankreuzen zeile-haken">
                  <input type="checkbox" checked={auswahl.has(p.id)} onChange={() => umschaltenAuswahl(p.id)} aria-label={t('sortiment.auswaehlen', { name: p.name })} />
                  <Haken an={auswahl.has(p.id)} />
                </label>
                <Gebaeck form={p.form} className="zeile-bild" />
                <div className="zeile-text">
                  <span className="zeile-name">{p.name} {p.nurFirmen && <span className="abzeichen firmen">{t('sortiment.nurFirmen')}</span>} {!p.aktiv && <span className="abzeichen">{t('sortiment.pausiert')}</span>}</span>
                  <span className="zeile-notiz">{p.notiz}</span>
                  <span className="zeile-rest">{euro(p.preis, loc)} · {!p.nurFirmen && `${t('sortiment.proTag', { n: p.kontingent })} · `}{t('sortiment.allergeneKurz')} {p.allergene.join(' ')}</span>
                </div>
                <div className="sortiment-aktionen">
                  <button type="button" className="knopf klein leise" aria-label={t('sortiment.hoch', { name: p.name })} disabled={i === 0}
                    onClick={() => nachAenderung(() => tauscheReihenfolge(b.id, p, liste[i - 1])).catch(() => {})}>↑</button>
                  <button type="button" className="knopf klein leise" aria-label={t('sortiment.runter', { name: p.name })} disabled={i === liste.length - 1}
                    onClick={() => nachAenderung(() => tauscheReihenfolge(b.id, p, liste[i + 1])).catch(() => {})}>↓</button>
                  <button type="button" className="knopf klein" data-bearbeiten={p.id} onClick={() => { setOffen(p.id); setGespeichert(false) }}>{t('sortiment.bearbeiten')}</button>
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

      {gewaehlt.length > 0 && offen === null && (
        <div className="sammelleiste" role="region" aria-label={t('sortiment.sammel.titel')}>
          <p className="sammel-zahl">{t('sortiment.sammel.gewaehlt', { count: gewaehlt.length })}</p>
          <label className="ankreuzen sammel-pruefung">
            <input type="checkbox" checked={geprueft} onChange={(e) => setGeprueft(e.target.checked)} />
            <Haken an={geprueft} />
            <span>{t('sortiment.sammel.geprueft')}</span>
          </label>
          <div className="knopf-reihe">
            <button type="button" className="knopf" disabled={!geprueft || arbeitet || gewaehlt.every((p) => p.aktiv)}
              onClick={() => sammel(() => setzeAktiv(b.id, gewaehlt.filter((p) => !p.aktiv), true))}>
              {t('sortiment.sammel.freigeben')}
            </button>
            <button type="button" className="knopf leise" disabled={arbeitet || gewaehlt.every((p) => !p.aktiv)}
              onClick={() => sammel(() => setzeAktiv(b.id, gewaehlt.filter((p) => p.aktiv), false))}>
              {t('sortiment.sammel.pausieren')}
            </button>
            <button type="button" className="link-knopf gefahr" disabled={arbeitet}
              onClick={() => { if (window.confirm(t('sortiment.sammel.loeschenFrage', { count: gewaehlt.length }))) sammel(() => loescheProdukte(b.id, gewaehlt.map((p) => p.id))) }}>
              {t('sortiment.sammel.loeschen')}
            </button>
            <button type="button" className="link-knopf" onClick={() => alleAnkreuzen(false)}>{t('sortiment.sammel.aufheben')}</button>
          </div>
        </div>
      )}

      <Fehler code={fehler} />
      {gespeichert && <p className="erfolg" role="status">{t('gespeichert')}</p>}
      {offen === null && !vorlage && (
        liste.length >= MAX_PRODUKTE
          ? <p className="feld-hilfe">{t('sortiment.voll', { max: MAX_PRODUKTE })}</p>
          : (
            <div className="knopf-reihe">
              <button type="button" className="knopf" data-bearbeiten="neu" onClick={() => { setOffen('neu'); setGespeichert(false) }}>{t('sortiment.neu')}</button>
              <button type="button" className={liste.length === 0 ? 'knopf leise' : 'link-knopf'} onClick={() => { setVorlage(true); setGespeichert(false) }}>
                {t('sortiment.vorlage.oeffnen')}
              </button>
            </div>
          )
      )}
      {vorlage && (
        <VorlagenAuswahl
          sprache={b.stammdaten.sprache}
          namen={liste.map((p) => p.name)}
          platz={MAX_PRODUKTE - liste.length}
          uebernehmen={(auswahl) => nachAenderung(() => legeProdukteAn(b.id, auswahl.map((v, i) => ausVorlage(v, b.stammdaten.sprache, naechsteReihenfolge + i)))).then((neu) => {
            setVorlage(false)
            // Das eben Übernommene ist pausiert und gleich angekreuzt: prüfen, dann in einem Zug freigeben.
            if (neu) setAuswahl(new Set(neu.filter((x) => !x.aktiv).map((x) => x.id)))
          })}
          abbrechen={() => setVorlage(false)}
        />
      )}
    </section>
  )
}

/**
 * Ein Grundsortiment zum Ankreuzen. Was schon im Sortiment steht, ist nicht angekreuzt;
 * alles Übernommene kommt pausiert, damit es vor dem Zettel jemand prüft (Allergene!).
 */
function VorlagenAuswahl({ sprache, namen, platz, uebernehmen, abbrechen }: {
  sprache: 'de' | 'en'
  namen: string[]
  platz: number
  uebernehmen: (auswahl: typeof SORTIMENT_VORLAGE) => Promise<unknown>
  abbrechen: () => void
}) {
  const { t } = useTranslation('verwaltung')
  const loc = useLocale()
  const [gewaehlt, setGewaehlt] = useState(() => new Set(SORTIMENT_VORLAGE.filter((v) => !schonDa(v, namen)).map((v) => v.schluessel)))
  const [laeuft, setLaeuft] = useState(false)
  const auswahl = SORTIMENT_VORLAGE.filter((v) => gewaehlt.has(v.schluessel))
  const umschalten = (s: string) => setGewaehlt((alt) => {
    const neu = new Set(alt)
    if (neu.has(s)) neu.delete(s)
    else neu.add(s)
    return neu
  })

  return (
    <div className="vorlage">
      <h3>{t('sortiment.vorlage.titel')}</h3>
      <p className="feld-hilfe">{t('sortiment.vorlage.text')}</p>
      <ul className="vorlage-liste">
        {SORTIMENT_VORLAGE.map((v) => (
          <li key={v.schluessel}>
            <label className="ankreuzen">
              <input type="checkbox" checked={gewaehlt.has(v.schluessel)} onChange={() => umschalten(v.schluessel)} />
              <Haken an={gewaehlt.has(v.schluessel)} />
              <span>
                {v.name[sprache]} <small className="feld-hilfe">{euro(v.preis, loc)} · {v.allergene.join(' ')}{schonDa(v, namen) ? ` · ${t('sortiment.vorlage.schonDa')}` : ''}</small>
              </span>
            </label>
          </li>
        ))}
      </ul>
      {auswahl.length > platz && <p className="fehlermeldung">{t('sortiment.voll', { max: MAX_PRODUKTE })}</p>}
      <div className="knopf-reihe">
        <button
          type="button" className="knopf" disabled={laeuft || auswahl.length === 0 || auswahl.length > platz}
          onClick={() => { setLaeuft(true); uebernehmen(auswahl).catch(() => {}).finally(() => setLaeuft(false)) }}
        >
          {t('sortiment.vorlage.uebernehmen', { count: auswahl.length })}
        </button>
        <button type="button" className="link-knopf" onClick={abbrechen}>{t('sortiment.abbrechen')}</button>
      </div>
    </div>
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
  const loc = useLocale()
  const neu = !loeschen
  const [d, setD] = useState<ProduktDaten>(start)
  // Preis und Menge als Text, damit „0,6“ beim Tippen nicht springt.
  const [preis, setPreis] = useState(start.name ? betragFeld(start.preis, loc) : '')
  const [kontingent, setKontingent] = useState(String(start.kontingent))
  const [fehler, setFehler] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const setze = <K extends keyof ProduktDaten>(k: K, v: ProduktDaten[K]) => setD((alt) => ({ ...alt, [k]: v }))
  const umschalten = (a: Allergen) => setze('allergene', d.allergene.includes(a) ? d.allergene.filter((x) => x !== a) : [...d.allergene, a])

  const absenden = async (e: FormEvent) => {
    e.preventDefault()
    const fertig: ProduktDaten = { ...d, name: d.name.trim(), notiz: d.notiz.trim(), preis: preisAus(preis), kontingent: d.nurFirmen && !kontingent.trim() ? start.kontingent : Number(kontingent) }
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
      <div>
        <label className="ankreuzen">
          <input type="checkbox" checked={d.nurFirmen} onChange={(e) => setze('nurFirmen', e.target.checked)} />
          <Haken an={d.nurFirmen} />
          <span>{t('sortiment.nurFirmenFeld')}</span>
        </label>
        {d.nurFirmen && <p className="feld-hilfe">{t('sortiment.nurFirmenHilfe')}{!neu && !start.nurFirmen && ` ${t('sortiment.nurFirmenWechsel')}`}</p>}
      </div>
      <div className="feld-reihe zweispaltig">
        <label className="feld">
          <span>{t(d.nurFirmen ? 'sortiment.listenpreis' : 'sortiment.preis')}</span>
          <input required inputMode="decimal" value={preis} onChange={(e) => setPreis(e.target.value)} placeholder={betragFeld(0.6, loc)} />
        </label>
        {/* Das Kontingent gilt für den Zettel; für Firmen steht die Höchstmenge in ihrer Preisliste. */}
        {!d.nurFirmen && (
          <label className="feld">
            <span>{t('sortiment.kontingent')}</span>
            <input required type="number" min={0} max={10000} step={1} inputMode="numeric" value={kontingent} onChange={(e) => setKontingent(e.target.value)} />
          </label>
        )}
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
        <span>{t(d.nurFirmen ? 'sortiment.aktivFirmen' : 'sortiment.aktiv')}</span>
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
