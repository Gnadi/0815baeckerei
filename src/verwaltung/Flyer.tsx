import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Gebaeck } from '../components/Gebaeck'
import { adresseVon } from '../lib/ziel'
import { qrPfad } from '../lib/qr'
import { ladeBaeckereiSeite } from '../services/baeckereien'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import { locale, uhr, wochentagKurz } from '../shared/format'
import { lieferzeit, naechsteLiefertage } from '../shared/liefertage'
import type { BaeckereiSeite } from '../shared/typen'
import { wandzeit } from '../shared/zeit'

type Format = 'a6' | 'a4'

function Qr({ text }: { text: string }) {
  const { d, groesse } = useMemo(() => qrPfad(text), [text])
  // Vier Module Ruhezone ringsum, wie die Norm es verlangt – sonst lesen manche Handys den Code nicht.
  return (
    <svg className="flyer-qr" viewBox={`-4 -4 ${groesse + 8} ${groesse + 8}`} role="img" aria-label={text} shapeRendering="crispEdges">
      <rect x={-4} y={-4} width={groesse + 8} height={groesse + 8} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  )
}

/**
 * Flyer und Aushang zum Ausdrucken: Name, ein Satz, Liefertage, Gebiet und ein QR-Code zum
 * Zettel. Solche Betriebe gewinnen Kundschaft im Geschäft und im Postkasten, nicht über Werbung
 * im Netz. Die Texte stehen in der Sprache der Bäckerei, nicht der Oberfläche – der Flyer ist
 * für ihre Kundschaft. Inhalte kommen aus der veröffentlichten Seite, also genau dem, was der
 * QR-Code dann zeigt.
 */
export function Flyer({ b }: { b: VerwalteteBaeckerei }) {
  const { t, i18n } = useTranslation('verwaltung')
  const [seite, setSeite] = useState<BaeckereiSeite | null | 'fehler'>(null)
  const [format, setFormat] = useState<Format>('a6')
  const [titel, setTitel] = useState<string | null>(null)
  const [text, setText] = useState<string | null>(null)

  useEffect(() => { ladeBaeckereiSeite(b.slug).then(setSeite).catch(() => setSeite('fehler')) }, [b.slug])

  if (seite === null) return <section className="verwaltung-abschnitt erster"><p className="hand kuli">…</p></section>
  if (seite === 'fehler') return <section className="verwaltung-abschnitt erster"><p className="fehlermeldung">{t('flyer.fehler')}</p></section>

  const f = i18n.getFixedT(seite.sprache, 'verwaltung')
  const loc = locale(seite.sprache)
  const e = seite.einstellungen
  const adresse = adresseVon(b.slug)
  const tage = [...e.liefertage]
    .sort((x, y) => ((x + 6) % 7) - ((y + 6) % 7))
    .map((w) => wochentagKurz(new Date(2026, 10, 1 + w), loc))
    .join(', ')
  const beispiel = naechsteLiefertage(wandzeit(new Date()), e, 1)[0] ?? new Date(2026, 10, 28)
  const { beginn, ende } = lieferzeit(beispiel, e)
  const schluss = e.bestellschluss.tageVorher === 0 ? f('flyer.inhalt.schlussAmTag', { uhr: e.bestellschluss.uhrzeit })
    : f('flyer.inhalt.schlussVorher', { count: e.bestellschluss.tageVorher, uhr: e.bestellschluss.uhrzeit })
  const titelText = titel ?? f('flyer.inhalt.titel')
  const textText = text ?? f('flyer.inhalt.text', { schluss })
  const telefon = seite.kontakt?.telefon
  // Drei Zeichnungen aus dem eigenen Sortiment füllen die Mitte; ohne Sortiment ein Klassiker.
  const formen = [...new Set(seite.produkte.map((p) => p.form))].slice(0, 3)
  if (formen.length === 0) formen.push('semmel', 'brezel', 'laib')

  const blatt = (i: number) => (
    <article key={i} className="flyer" style={seite.farbe ? { ['--akzent' as string]: seite.farbe } : undefined}>
      <header className="flyer-kopf">
        {seite.logoUrl ? <img className="flyer-logo" src={seite.logoUrl} alt="" /> : <Gebaeck form="semmel" className="flyer-logo" />}
        <div>
          <p className="flyer-name">{seite.name}</p>
          {seite.ort && <p className="flyer-ort">{seite.ort}</p>}
        </div>
      </header>
      <p className="flyer-titel">{titelText}</p>
      <p className="flyer-text">{textText}</p>
      <dl className="flyer-daten">
        <dt>{f('flyer.inhalt.wann')}</dt>
        <dd>{tage} · {uhr(beginn, loc)}–{uhr(ende, loc)}</dd>
        {e.liefergebiet.plz.length > 0 && (<><dt>{f('flyer.inhalt.wo')}</dt><dd>{e.liefergebiet.plz.join(', ')}</dd></>)}
        <dt>{f('flyer.inhalt.zahlen')}</dt>
        <dd>{e.kartenzahlung ? f('flyer.inhalt.barKarte') : f('flyer.inhalt.bar')}</dd>
      </dl>
      <div className="flyer-gebaeck" aria-hidden>
        {formen.map((form, i) => <Gebaeck key={i} form={form} />)}
      </div>
      <footer className="flyer-fuss">
        <Qr text={`https://${adresse}`} />
        <div>
          <p className="flyer-scan">{f('flyer.inhalt.scannen')}</p>
          <p className="flyer-adresse">{adresse}</p>
          {telefon && <p className="flyer-telefon">{f('flyer.inhalt.telefon', { telefon })}</p>}
          <p className="flyer-klein">{f('flyer.inhalt.ohneKonto')}</p>
        </div>
      </footer>
    </article>
  )

  return (
    <section className="verwaltung-abschnitt erster flyer-seite">
      <style>{'@page { size: A4 portrait; margin: 4mm 0 0; }'}</style>
      <div className="nicht-drucken">
        <h2>{t('flyer.titel')}</h2>
        <p className="feld-hilfe">{t('flyer.text')}</p>
        <div className="chips" role="group" aria-label={t('flyer.format')}>
          {(['a6', 'a4'] as Format[]).map((x) => (
            <button key={x} type="button" className={format === x ? 'aktiv' : ''} aria-pressed={format === x} onClick={() => setFormat(x)}>{t(`flyer.formate.${x}`)}</button>
          ))}
        </div>
        <label className="feld">
          <span>{t('flyer.ueberschrift')}</span>
          <input maxLength={60} value={titelText} onChange={(ev) => setTitel(ev.target.value)} />
        </label>
        <label className="feld">
          <span>{t('flyer.satz')}</span>
          <textarea rows={3} maxLength={220} value={textText} onChange={(ev) => setText(ev.target.value)} />
        </label>
        {seite.produkte.length === 0 && <p className="fehlermeldung">{t('flyer.leer')}</p>}
        <p className="feld-hilfe">{t('flyer.drucken', { adresse })}</p>
        <p><button type="button" className="knopf" onClick={() => window.print()}>{t('flyer.druckenKnopf')}</button></p>
      </div>
      <div className="flyer-huelle">
        <div className={`flyer-bogen flyer-${format}`}>
          {format === 'a6' ? [0, 1, 2, 3].map(blatt) : blatt(0)}
        </div>
      </div>
    </section>
  )
}
