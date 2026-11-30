import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

// Diagramme für die Auswertung, ohne Bibliothek: SVG und ein paar Divs. Regeln (docs/AUSWERTUNG.md):
// Farbe nur auf den Markierungen, Text bleibt in Tusche; Säulen höchstens 24 px breit mit 4 px
// runder Spitze; 2 px Papierlücke zwischen gestapelten Teilen; ab zwei Reihen eine Legende; jeder
// Wert ist auch ohne Maus erreichbar (Tastatur, Tabelle).

/** Geprüft mit dem Palette-Validator auf dem Papier #fbf8f1 (Farbsehschwächen, Kontrast). */
export const FARBEN = {
  eins: '#2d47a8',
  zwei: '#d0661c',
  leise: '#b9ad99',
  schiene: '#ebe3d4',
  gitter: '#e6ddcc',
  achse: '#c9bda8',
  papier: '#fbf8f1',
}

/** Breite eines Elements in Pixeln, folgt der Größe des Fensters. */
function useBreite<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null)
  const [breite, setBreite] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    setBreite(el.clientWidth)
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => setBreite(Math.round(e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, breite]
}

/** Runde Teilstriche: 0, 5, 10 … bis über das Maximum. */
export function teilstriche(max: number, anzahl = 4): number[] {
  if (max <= 0) return [0, 1]
  const roh = max / anzahl
  const zehner = 10 ** Math.floor(Math.log10(roh))
  const schritt = [1, 2, 2.5, 5, 10].map((f) => f * zehner).find((s) => s >= roh) ?? 10 * zehner
  const striche: number[] = []
  for (let v = 0; v < max + schritt * 0.999; v += schritt) striche.push(Math.round(v * 100) / 100)
  return striche
}

/** Kleine Verlaufslinie ohne Achsen; der letzte Punkt ist markiert. Werte stehen in der Kachel. */
export function Verlaufslinie({ werte }: { werte: number[] }) {
  if (werte.length < 2) return null
  const b = 120
  const h = 32
  const max = Math.max(...werte, 1)
  const punkte = werte.map((w, i) => [3 + (i / (werte.length - 1)) * (b - 6), h - 4 - (w / max) * (h - 8)])
  const [lx, ly] = punkte[punkte.length - 1]
  return (
    <svg className="verlaufslinie" viewBox={`0 0 ${b} ${h}`} aria-hidden>
      <polyline points={punkte.map((p) => p.join(',')).join(' ')} fill="none" stroke={FARBEN.leise} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r={4} fill={FARBEN.eins} stroke={FARBEN.papier} strokeWidth={2} />
    </svg>
  )
}

interface KachelProps {
  titel: string
  wert: string
  /** Veränderung gegenüber vorher (0.12 = +12 %), null = kein Vergleich möglich. */
  delta?: number | null
  /** Bei Stornos ist weniger besser. */
  gutWennHoch?: boolean
  vergleich?: string
  verlauf?: number[]
  zusatz?: string
}

/** Kennzahl mit Vergleich und Verlauf. Das Vorzeichen steht als Pfeil und Text da, nicht nur als Farbe. */
export function Kachel({ titel, wert, delta, gutWennHoch = true, vergleich, verlauf, zusatz }: KachelProps) {
  const { t } = useTranslation('verwaltung')
  const richtung = delta == null || Math.abs(delta) < 0.005 ? 'gleich' : delta > 0 ? 'hoch' : 'runter'
  const gut = richtung === 'gleich' ? null : (richtung === 'hoch') === gutWennHoch
  return (
    <div className="kachel">
      <p className="kachel-titel">{titel}</p>
      <p className="kachel-wert">{wert}</p>
      {delta !== undefined && (
        <p className={`kachel-delta ${gut === null ? '' : gut ? 'gut' : 'schlecht'}`}>
          {delta === null ? t('auswertung.keinVergleich') : (
            <>
              <span aria-hidden>{richtung === 'hoch' ? '▲' : richtung === 'runter' ? '▼' : '■'}</span>{' '}
              {`${delta > 0 ? '+' : ''}${Math.round(delta * 100)} %`}
              {vergleich && <span className="kachel-vergleich"> {vergleich}</span>}
            </>
          )}
        </p>
      )}
      {zusatz && <p className="kachel-zusatz">{zusatz}</p>}
      {verlauf && <Verlaufslinie werte={verlauf} />}
    </div>
  )
}

export interface Reihe {
  name: string
  farbe: string
}

export interface Saeule {
  /** Unter der Säule (gekürzt). */
  kurz: string
  /** Im Tooltip. */
  lang: string
  /** Ein Wert je Reihe, von unten nach oben gestapelt. */
  werte: number[]
}

/**
 * Säulen, gestapelt, wenn es mehrere Reihen gibt. Jede Säule ist per Tab erreichbar und zeigt
 * dann (wie beim Darüberfahren) alle Werte; die übrigen Säulen treten zurück.
 */
export function Saeulen({ saeulen, reihen, format, beschriftung }: {
  saeulen: Saeule[]
  reihen: Reihe[]
  format: (n: number) => string
  /** Für Screenreader: was die Säulen zeigen. */
  beschriftung: string
}) {
  const [ref, breite] = useBreite<HTMLDivElement>()
  const [aktiv, setAktiv] = useState<number | null>(null)
  const hoehe = 200
  const links = 44
  const unten = 24
  const oben = 8
  const summen = saeulen.map((s) => s.werte.reduce((a, b) => a + b, 0))
  const striche = teilstriche(Math.max(...summen, 0))
  const max = striche[striche.length - 1]
  const innen = Math.max(0, breite - links - 4)
  const band = saeulen.length ? innen / saeulen.length : 0
  const dicke = Math.max(4, Math.min(24, band * 0.6))
  const y = (v: number) => oben + (hoehe - oben - unten) * (1 - v / max)
  // Beschriftung nur so oft, wie sie nebeneinander passt (etwa 44 px je Text).
  const jede = Math.max(1, Math.ceil(44 / Math.max(band, 1)))

  return (
    <div className="saeulen" ref={ref}>
      {reihen.length > 1 && <Legende reihen={reihen} />}
      {breite > 0 && (
        <svg width={breite} height={hoehe} role="group" aria-label={beschriftung} onMouseLeave={() => setAktiv(null)}>
          {striche.map((s) => (
            <g key={s}>
              <line x1={links} x2={breite} y1={y(s)} y2={y(s)} stroke={s === 0 ? FARBEN.achse : FARBEN.gitter} strokeWidth={1} />
              <text x={links - 6} y={y(s)} dy="0.32em" textAnchor="end" className="achse-text">{format(s)}</text>
            </g>
          ))}
          {saeulen.map((s, i) => {
            const x = links + band * i + (band - dicke) / 2
            let basis = 0
            const teile = s.werte.map((w, r) => {
              const von = basis
              basis += w
              return { r, von, bis: basis }
            }).filter((tl) => tl.bis > tl.von)
            const oberstes = teile[teile.length - 1]?.r
            return (
              <g
                key={i} tabIndex={0} role="img"
                aria-label={`${s.lang}: ${reihen.map((r, j) => `${r.name} ${format(s.werte[j])}`).join(', ')}`}
                onMouseEnter={() => setAktiv(i)} onFocus={() => setAktiv(i)} onBlur={() => setAktiv(null)}
                className="saeule" opacity={aktiv === null || aktiv === i ? 1 : 0.45}
              >
                <rect x={links + band * i} y={oben} width={band} height={hoehe - oben - unten} fill="transparent" />
                {teile.map((tl) => {
                  // 2 px Papier zwischen gestapelten Teilen; nur das oberste bekommt die runde Spitze.
                  const y1 = y(tl.bis) + (tl.r === oberstes ? 0 : 1)
                  const y2 = y(tl.von) - (tl.von === 0 ? 0 : 1)
                  const h = Math.max(0, y2 - y1)
                  const rad = tl.r === oberstes ? Math.min(4, h, dicke / 2) : 0
                  return <path key={tl.r} d={eckig(x, y1, dicke, h, rad)} fill={reihen[tl.r].farbe} />
                })}
                {i % jede === 0 && <text x={links + band * i + band / 2} y={hoehe - 6} textAnchor="middle" className="achse-text">{s.kurz}</text>}
              </g>
            )
          })}
        </svg>
      )}
      {aktiv !== null && saeulen[aktiv] && (
        <div className="tooltip" style={{ left: Math.min(Math.max(links + band * aktiv + band / 2, 70), breite - 70) }} role="status">
          <strong>{format(summen[aktiv])}</strong>
          <span className="tooltip-titel">{saeulen[aktiv].lang}</span>
          {reihen.length > 1 && reihen.map((r, j) => (
            <span key={r.name} className="tooltip-zeile"><i style={{ background: r.farbe }} aria-hidden /> {format(saeulen[aktiv].werte[j])} {r.name}</span>
          ))}
        </div>
      )}
    </div>
  )
}

/** Ein Rechteck mit runden Ecken nur oben (die Säule wächst von der Grundlinie). */
function eckig(x: number, y: number, b: number, h: number, r: number): string {
  if (h <= 0) return ''
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + b - r}Q${x + b},${y} ${x + b},${y + r}V${y + h}Z`
}

export function Legende({ reihen }: { reihen: Reihe[] }) {
  return (
    <ul className="legende">
      {reihen.map((r) => <li key={r.name}><i style={{ background: r.farbe }} aria-hidden />{r.name}</li>)}
    </ul>
  )
}

export interface Zeile {
  id: string
  name: string
  wert: number
  /** Die Zahl an der Balkenspitze. */
  text: string
  /** Leiser Zusatz unter dem Namen. */
  zusatz?: string
}

/**
 * Rangliste als Balken auf einer Grundlinie, größter zuerst. Mit `waehle` ist jede Zeile ein Knopf,
 * der ins Detail führt.
 */
export function Balkenliste({ zeilen, waehle, gewaehlt, farbe = FARBEN.eins }: {
  zeilen: Zeile[]
  waehle?: (id: string) => void
  gewaehlt?: string | null
  farbe?: string
}) {
  const max = Math.max(...zeilen.map((z) => z.wert), 1)
  return (
    <ol className="balkenliste">
      {zeilen.map((z) => {
        const inhalt = (
          <>
            <span className="balken-name">{z.name}{z.zusatz && <small>{z.zusatz}</small>}</span>
            <span className="balken-spur"><span className="balken" style={{ width: `${(z.wert / max) * 100}%`, background: farbe }} /></span>
            <span className="balken-zahl">{z.text}</span>
          </>
        )
        return (
          <li key={z.id} className={gewaehlt === z.id ? 'gewaehlt' : ''}>
            {waehle ? <button type="button" aria-pressed={gewaehlt === z.id} onClick={() => waehle(z.id)}>{inhalt}</button> : <div>{inhalt}</div>}
          </li>
        )
      })}
    </ol>
  )
}

/** Ein Anteil an einer Grenze (Auslastung, Kontingent). Über 100 % läuft die Füllung voll. */
export function Meter({ anteil, beschriftung, zweiter }: { anteil: number; beschriftung: string; zweiter?: number }) {
  const breite = (a: number) => `${Math.min(1, Math.max(0, a)) * 100}%`
  return (
    <span className="meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(anteil * 100)} aria-label={beschriftung}>
      <span className="meter-fuellung" style={{ width: breite(anteil), background: FARBEN.eins }} />
      {/* Was noch dazukommt (Abos), als zweite, hellere Stufe dahinter. */}
      {zweiter !== undefined && zweiter > 0 && (
        <span className="meter-fuellung zweite" style={{ left: breite(anteil), width: breite(Math.min(zweiter, 1 - Math.min(1, anteil))), background: FARBEN.zwei }} />
      )}
    </span>
  )
}

/** Ein Ganzes in Teilen, schmal und ohne Text – die Legende darunter nennt Namen, Zahl und Anteil. */
export function Segmentbalken({ teile, format }: { teile: { name: string; wert: number; farbe: string }[]; format: (n: number) => string }) {
  const summe = teile.reduce((s, x) => s + x.wert, 0)
  if (summe === 0) return null
  const sichtbar = teile.filter((x) => x.wert > 0)
  return (
    <div className="segmentbalken-huelle">
      <span className="segmentbalken" aria-hidden>
        {sichtbar.map((x) => <span key={x.name} style={{ flexGrow: x.wert, background: x.farbe }} />)}
      </span>
      <ul className="legende">
        {teile.map((x) => (
          <li key={x.name}><i style={{ background: x.farbe }} aria-hidden />{x.name} <strong>{format(x.wert)}</strong> <small>({Math.round((x.wert / summe) * 100)} %)</small></li>
        ))}
      </ul>
    </div>
  )
}

export interface Tabelle {
  kopf: string[]
  zeilen: (string | number)[][]
}

/**
 * Ein Abschnitt der Auswertung mit Überschrift und einem Knopf, der statt des Diagramms die
 * Zahlen als Tabelle zeigt – zum Nachlesen, Abschreiben und für Screenreader.
 */
export function Diagrammabschnitt({ titel, unter, tabelle, children, aktion }: {
  titel: string
  unter?: string
  tabelle?: Tabelle
  children: ReactNode
  aktion?: ReactNode
}) {
  const { t } = useTranslation('verwaltung')
  const [alsTabelle, setAlsTabelle] = useState(false)
  const id = useId()
  return (
    <section className="diagramm" aria-labelledby={id}>
      <div className="diagramm-kopf">
        <div>
          <h3 id={id}>{titel}</h3>
          {unter && <p className="feld-hilfe">{unter}</p>}
        </div>
        <div className="diagramm-aktionen nicht-drucken">
          {aktion}
          {tabelle && (
            <button type="button" className="link-knopf" aria-pressed={alsTabelle} onClick={() => setAlsTabelle((x) => !x)}>
              {alsTabelle ? t('auswertung.alsDiagramm') : t('auswertung.alsTabelle')}
            </button>
          )}
        </div>
      </div>
      {alsTabelle && tabelle ? (
        <div className="tabelle-huelle">
          <table className="daten-tabelle">
            <thead><tr>{tabelle.kopf.map((k) => <th key={k} scope="col">{k}</th>)}</tr></thead>
            <tbody>{tabelle.zeilen.map((z, i) => <tr key={i}>{z.map((w, j) => (j === 0 ? <th key={j} scope="row">{w}</th> : <td key={j}>{w}</td>))}</tr>)}</tbody>
          </table>
        </div>
      ) : children}
    </section>
  )
}
