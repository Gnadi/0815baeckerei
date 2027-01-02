import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Balkenliste, Diagrammabschnitt, FARBEN, Kachel, Meter, Saeulen, Segmentbalken, type Reihe, type Saeule } from '../components/Diagramme'
import { useLocale } from '../i18n/useLocale'
import { Fehler } from '../components/Fehler'
import {
  abErsterBestellung, eimerListe, fensterFuer, inSpanne, jeFirma, kennzahlen, liefertageIn, ohneFirmen, produkte, produktVerlauf, verlauf, veraenderung, wochentage, zaehle,
  type EimerWerte, type Fenster, type Zeitraum,
} from '../lib/auswertung'
import { ladeBaeckereiSeite } from '../services/baeckereien'
import { ladeBestellungenZeitraum } from '../services/bestellungen'
import { fehlerCode } from '../services/fehlergrund'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import type { VerwalteteBestellung } from '../services/pruefeBestellung'
import { euro, tagMonat, wochentag, wochentagKurz } from '../shared/format'
import { minuten } from '../shared/bereinigen'
import { ausSchluessel, wandzeit } from '../shared/zeit'

const ZEITRAEUME: Zeitraum[] = ['4w', '12w', '12m']
type Mass = 'umsatz' | 'bestellungen' | 'stueck'

/** Zahlen in der Sprache der Oberfläche; ab 10.000 kurz („12,9 Tsd.“). */
export function zahlFormat(loc: string) {
  const voll = new Intl.NumberFormat(loc, { maximumFractionDigits: 1 })
  const kurz = new Intl.NumberFormat(loc, { notation: 'compact', maximumFractionDigits: 1 })
  return (n: number) => (Math.abs(n) >= 10_000 ? kurz.format(n) : voll.format(n))
}
export const prozent = (n: number) => `${Math.round(n * 100)} %`

/** Beschriftung eines Eimers: Woche ab Montag oder Monat. */
export function eimerText(eimer: string, art: Fenster['eimer'], loc: string): { kurz: string; lang: string } {
  if (art === 'monat') {
    const d = new Date(Number(eimer.slice(0, 4)), Number(eimer.slice(5, 7)) - 1, 1)
    return { kurz: d.toLocaleDateString(loc, { month: 'short' }), lang: d.toLocaleDateString(loc, { month: 'long', year: 'numeric' }) }
  }
  const d = ausSchluessel(eimer)!
  return { kurz: tagMonat(d, loc), lang: `${wochentagKurz(d, loc)} ${tagMonat(d, loc)} – ${tagMonat(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 6), loc)}` }
}

export const massWert = (w: EimerWerte, m: Mass) => w[m].abo + w[m].einzel

/**
 * Die Auswertung: oben der Zeitraum, der für alles darunter gilt; dann die Kennzahlen gegen den
 * gleich langen Zeitraum davor; darunter Verlauf, Gebäck (mit Detail), Tage und Zeiten, Kundschaft
 * und Stornos. Aufbau und Gründe: docs/AUSWERTUNG.md.
 */
export function Auswertung({ b }: { b: VerwalteteBaeckerei }) {
  const { t } = useTranslation('verwaltung')
  const loc = useLocale()
  const [zeitraum, setZeitraum] = useState<Zeitraum>('4w')
  const [daten, setDaten] = useState<VerwalteteBestellung[] | null>(null)
  const [laedt, setLaedt] = useState(true)
  const [fehler, setFehler] = useState<string | null>(null)
  const [kontingente, setKontingente] = useState<Map<string, number>>(new Map())

  const fenster = useMemo(() => fensterFuer(zeitraum, wandzeit(new Date())), [zeitraum])

  useEffect(() => {
    let aktiv = true
    setLaedt(true)
    setFehler(null)
    // Beim Wechsel bleibt das alte Bild halb durchsichtig stehen, bis die neuen Zahlen da sind.
    ladeBestellungenZeitraum(b.id, fenster.davor.von, fenster.jetzt.bis)
      .then((l) => { if (aktiv) setDaten(l) })
      .catch((f) => { if (aktiv) { setFehler(fehlerCode(f)); setDaten((d) => d ?? []) } })
      .finally(() => { if (aktiv) setLaedt(false) })
    return () => { aktiv = false }
  }, [b.id, fenster])

  // Ohne Kontingente fehlt in der Auswertung nur die Auslastung; deshalb kein Fehler, nur ein Hinweis in der Konsole.
  useEffect(() => {
    let aktiv = true
    ladeBaeckereiSeite(b.slug)
      .then((s) => { if (aktiv) setKontingente(new Map((s?.produkte ?? []).map((p) => [p.id, p.kontingent]))) })
      .catch((f: unknown) => console.warn('Kontingente nicht geladen', f))
    return () => { aktiv = false }
  }, [b.slug])

  return (
    <section className="verwaltung-abschnitt erster auswertung">
      <h2>{t('auswertung.titel')}</h2>
      <p className="feld-hilfe">{t('auswertung.text')}</p>
      <div className="chips filter-zeile" role="group" aria-label={t('auswertung.zeitraum')}>
        {ZEITRAEUME.map((z) => (
          <button key={z} type="button" className={zeitraum === z ? 'aktiv' : ''} aria-pressed={zeitraum === z} onClick={() => setZeitraum(z)}>
            {t(`auswertung.zeitraeume.${z}`)}
          </button>
        ))}
        <span className="feld-hilfe filter-spanne">
          {tagMonat(ausSchluessel(fenster.jetzt.von)!, loc)} – {tagMonat(ausSchluessel(fenster.jetzt.bis)!, loc)}
        </span>
      </div>
      <Fehler code={fehler} />
      {daten === null ? <p className="hand kuli">…</p> : (
        <div className={laedt ? 'laedt' : ''} aria-busy={laedt}>
          <Inhalt b={b} alle={ohneFirmen(daten)} fenster={fenster} kontingente={kontingente} />
          <FirmenAbschnitt alle={daten} fenster={fenster} />
        </div>
      )}
    </section>
  )
}

function Inhalt({ b, alle, fenster, kontingente }: { b: VerwalteteBaeckerei; alle: VerwalteteBestellung[]; fenster: Fenster; kontingente: Map<string, number> }) {
  const { t } = useTranslation('verwaltung')
  const loc = useLocale()
  const zahl = zahlFormat(loc)
  const geld = (n: number) => euro(n, loc)
  const [mass, setMass] = useState<Mass>('umsatz')
  const [gebaeck, setGebaeck] = useState<string | null>(null)

  const r = useMemo(() => {
    const jetzt = alle.filter((x) => inSpanne(x.liefertag, fenster.jetzt))
    const davor = alle.filter((x) => inSpanne(x.liefertag, fenster.davor))
    const eimer = eimerListe(fenster.jetzt, fenster.eimer)
    const tage = liefertageIn(abErsterBestellung(fenster.jetzt, jetzt), b.einstellungen)
    return {
      jetzt, eimer, tage,
      kz: kennzahlen(jetzt), vorher: kennzahlen(davor),
      verlauf: verlauf(jetzt, eimer, fenster.eimer),
      produkte: produkte(jetzt, tage.length),
      wochentage: wochentage(jetzt, tage),
    }
  }, [alle, fenster, b.einstellungen])

  if (r.jetzt.length === 0) return <p className="feld-hilfe leer-auswertung">{t('auswertung.leer')}</p>

  const begrenzt = b.einstellungen.kapazitaet > 0
  const staerkster = Math.max(0, ...r.wochentage.map((w) => w.sackerlSchnitt))
  const reihen: Reihe[] = [{ name: t('auswertung.ausAbo'), farbe: FARBEN.eins }, { name: t('auswertung.einzeln'), farbe: FARBEN.zwei }]
  const eimerT = (e: string) => eimerText(e, fenster.eimer, loc)
  const format = mass === 'umsatz' ? geld : zahl
  const saeulen: Saeule[] = r.verlauf.map((w) => ({ ...eimerT(w.eimer), werte: [w[mass].abo, w[mass].einzel] }))
  const vergleich = t('auswertung.vsDavor')
  const linie = (m: Mass) => r.verlauf.map((w) => massWert(w, m))
  const gewaehlt = r.produkte.find((p) => p.id === gebaeck) ?? null

  const gueltig = r.jetzt.filter((x) => x.status !== 'storniert')
  const fensterZahlen = zaehle(r.jetzt, (x) => x.zeit).sort((a, x) => (minuten(a.name) || 0) - (minuten(x.name) || 0))
  const plz = zaehle(r.jetzt, (x) => x.adresse.plz || '–')
  const plzTop = plz.slice(0, 8)
  const plzRest = plz.slice(8).reduce((s, x) => s + x.anzahl, 0)
  const anteil = (n: number) => (gueltig.length ? n / gueltig.length : 0)
  const stornos = r.jetzt.filter((x) => x.status === 'storniert')

  return (
    <>
      <div className="kacheln">
        <Kachel titel={t('auswertung.k.umsatz')} wert={geld(r.kz.umsatz)} delta={veraenderung(r.kz.umsatz, r.vorher.umsatz)} vergleich={vergleich} verlauf={linie('umsatz')} />
        <Kachel titel={t('auswertung.k.bestellungen')} wert={zahl(r.kz.bestellungen)} delta={veraenderung(r.kz.bestellungen, r.vorher.bestellungen)} vergleich={vergleich} verlauf={linie('bestellungen')} />
        <Kachel titel={t('auswertung.k.stueck')} wert={zahl(r.kz.stueck)} delta={veraenderung(r.kz.stueck, r.vorher.stueck)} vergleich={vergleich} verlauf={linie('stueck')} />
        <Kachel titel={t('auswertung.k.schnitt')} wert={geld(r.kz.schnitt)} delta={veraenderung(r.kz.schnitt, r.vorher.schnitt)} vergleich={vergleich} />
        <Kachel titel={t('auswertung.k.haushalte')} wert={zahl(r.kz.haushalte)} delta={veraenderung(r.kz.haushalte, r.vorher.haushalte)} vergleich={vergleich} verlauf={r.verlauf.map((w) => w.haushalte)} />
        <Kachel titel={t('auswertung.k.stamm')} wert={prozent(r.kz.stammAnteil)} zusatz={r.vorher.bestellungen ? t('auswertung.vorher', { wert: prozent(r.vorher.stammAnteil) }) : undefined} />
      </div>
      <p className="feld-hilfe">{t('auswertung.hinweisKennzahlen')}</p>

      <Diagrammabschnitt
        titel={t('auswertung.verlauf.titel')}
        unter={t(`auswertung.verlauf.unter.${fenster.eimer}`)}
        aktion={(
          <span className="chips klein" role="group" aria-label={t('auswertung.verlauf.mass')}>
            {(['umsatz', 'bestellungen', 'stueck'] as Mass[]).map((m) => (
              <button key={m} type="button" className={mass === m ? 'aktiv' : ''} aria-pressed={mass === m} onClick={() => setMass(m)}>{t(`auswertung.mass.${m}`)}</button>
            ))}
          </span>
        )}
        tabelle={{
          kopf: [t(`auswertung.verlauf.${fenster.eimer}`), t('auswertung.ausAbo'), t('auswertung.einzeln'), t('auswertung.zusammen')],
          zeilen: r.verlauf.map((w) => [eimerT(w.eimer).lang, format(w[mass].abo), format(w[mass].einzel), format(massWert(w, mass))]),
        }}
      >
        <Saeulen saeulen={saeulen} reihen={reihen} format={format} beschriftung={t('auswertung.verlauf.titel')} />
      </Diagrammabschnitt>

      <Diagrammabschnitt
        titel={t('auswertung.gebaeck.titel')}
        unter={t('auswertung.gebaeck.unter')}
        tabelle={{
          kopf: [t('auswertung.gebaeck.name'), t('auswertung.mass.stueck'), t('auswertung.gebaeck.jeTag'), t('auswertung.mass.umsatz')],
          zeilen: r.produkte.map((p) => [p.name, zahl(p.stueck), zahl(p.jeLiefertag), geld(p.umsatz)]),
        }}
      >
        <Balkenliste
          zeilen={r.produkte.map((p) => ({ id: p.id, name: p.name, wert: p.stueck, text: zahl(p.stueck), zusatz: t('auswertung.gebaeck.zusatz', { schnitt: zahl(p.jeLiefertag), umsatz: geld(p.umsatz) }) }))}
          waehle={(id) => setGebaeck((alt) => (alt === id ? null : id))}
          gewaehlt={gebaeck}
        />
        {gewaehlt && (
          <GebaeckDetail
            key={gewaehlt.id} name={gewaehlt.name} jeLiefertag={gewaehlt.jeLiefertag} kontingent={kontingente.get(gewaehlt.id)}
            saeulen={produktVerlauf(r.jetzt, gewaehlt.id, r.eimer, fenster.eimer).map((n, i) => ({ ...eimerT(r.eimer[i]), werte: [n] }))}
            tage={wochentage(r.jetzt, r.tage, gewaehlt.id)} schliessen={() => setGebaeck(null)}
          />
        )}
      </Diagrammabschnitt>

      <Diagrammabschnitt
        titel={t('auswertung.tage.titel')}
        unter={begrenzt ? t('auswertung.tage.unter', { kapazitaet: b.einstellungen.kapazitaet }) : t('auswertung.tage.unterOhneGrenze')}
        tabelle={{
          kopf: [t('auswertung.tage.tag'), t('auswertung.tage.liefertage'), t('auswertung.tage.sackerl'), t('auswertung.tage.stueck'), ...(begrenzt ? [t('auswertung.tage.auslastung')] : [])],
          zeilen: r.wochentage.map((w) => [wochentag(new Date(2026, 10, 1 + w.wochentag), loc), w.tage, zahl(w.sackerlSchnitt), zahl(w.stueckSchnitt), ...(begrenzt ? [prozent(w.sackerlSchnitt / b.einstellungen.kapazitaet)] : [])]),
        }}
      >
        <ul className="meterliste">
          {r.wochentage.map((w) => {
            const name = wochentag(new Date(2026, 10, 1 + w.wochentag), loc)
            // Ohne Begrenzung misst der Balken am stärksten Wochentag und zeigt die Zahl statt eines Prozentwerts.
            const a = begrenzt ? w.sackerlSchnitt / b.einstellungen.kapazitaet : (staerkster > 0 ? w.sackerlSchnitt / staerkster : 0)
            const text = begrenzt ? prozent(a) : zahl(w.sackerlSchnitt)
            return (
              <li key={w.wochentag}>
                <span className="meter-name">{name}<small>{t('auswertung.tage.zeile', { sackerl: zahl(w.sackerlSchnitt), stueck: zahl(w.stueckSchnitt) })}</small></span>
                <Meter anteil={a} beschriftung={`${name}: ${text}`} />
                <span className="meter-zahl">{text}</span>
              </li>
            )
          })}
        </ul>
      </Diagrammabschnitt>

      <Diagrammabschnitt
        titel={t('auswertung.fenster.titel')}
        unter={t('auswertung.fenster.unter')}
        tabelle={{ kopf: [t('auswertung.fenster.ab'), t('auswertung.mass.bestellungen')], zeilen: fensterZahlen.map((f) => [f.name, f.anzahl]) }}
      >
        <Balkenliste zeilen={fensterZahlen.map((f) => ({ id: f.name, name: t('auswertung.fenster.zeit', { zeit: f.name }), wert: f.anzahl, text: `${zahl(f.anzahl)} · ${prozent(anteil(f.anzahl))}` }))} />
      </Diagrammabschnitt>

      <Diagrammabschnitt
        titel={t('auswertung.kundschaft.titel')}
        unter={t('auswertung.kundschaft.unter', { haushalte: zahl(r.kz.haushalte), stamm: prozent(r.kz.stammAnteil) })}
        tabelle={{ kopf: [t('auswertung.kundschaft.plz'), t('auswertung.mass.bestellungen')], zeilen: plz.map((p) => [p.name, p.anzahl]) }}
      >
        <h4>{t('auswertung.kundschaft.wohin')}</h4>
        <Balkenliste zeilen={[
          ...plzTop.map((p) => ({ id: p.name, name: p.name, wert: p.anzahl, text: `${zahl(p.anzahl)} · ${prozent(anteil(p.anzahl))}` })),
          ...(plzRest ? [{ id: '…', name: t('auswertung.kundschaft.andere'), wert: plzRest, text: `${zahl(plzRest)} · ${prozent(anteil(plzRest))}` }] : []),
        ]} />
        <div className="segmente">
          <div>
            <h4>{t('auswertung.kundschaft.wie')}</h4>
            <Segmentbalken format={zahl} teile={[
              { name: t('auswertung.ausAbo'), wert: gueltig.filter((x) => x.abo).length, farbe: FARBEN.eins },
              { name: t('auswertung.einzeln'), wert: gueltig.filter((x) => !x.abo).length, farbe: FARBEN.zwei },
            ]} />
          </div>
          <div>
            <h4>{t('auswertung.kundschaft.woher')}</h4>
            <Segmentbalken format={zahl} teile={[
              { name: t('auswertung.kundschaft.zettel'), wert: gueltig.filter((x) => !x.eingetragen).length, farbe: FARBEN.eins },
              { name: t('auswertung.kundschaft.eingetragen'), wert: gueltig.filter((x) => x.eingetragen).length, farbe: FARBEN.zwei },
            ]} />
          </div>
          <div>
            <h4>{t('auswertung.kundschaft.zahlung')}</h4>
            <Segmentbalken format={zahl} teile={[
              { name: t('bestellungen.zahlung.bar'), wert: gueltig.filter((x) => x.zahlung === 'bar').length, farbe: FARBEN.eins },
              { name: t('bestellungen.zahlung.karte'), wert: gueltig.filter((x) => x.zahlung === 'karte').length, farbe: FARBEN.zwei },
            ]} />
          </div>
        </div>
        {gueltig.some((x) => x.ausserhalbGebiet) && (
          <p className="feld-hilfe">{t('auswertung.kundschaft.ausserhalb', { count: gueltig.filter((x) => x.ausserhalbGebiet).length })}</p>
        )}
      </Diagrammabschnitt>

      <Diagrammabschnitt titel={t('auswertung.storno.titel')} unter={t('auswertung.storno.unter', { anzahl: zahl(r.kz.storniert), quote: prozent(r.kz.stornoQuote) })}>
        {stornos.length === 0 ? <p className="feld-hilfe">{t('auswertung.storno.keine')}</p> : (
          <Segmentbalken format={zahl} teile={[
            { name: t('auswertung.storno.kunde'), wert: stornos.filter((x) => x.storniertVon !== 'baeckerei').length, farbe: FARBEN.eins },
            { name: t('auswertung.storno.baeckerei'), wert: stornos.filter((x) => x.storniertVon === 'baeckerei').length, farbe: FARBEN.zwei },
          ]} />
        )}
      </Diagrammabschnitt>
    </>
  )
}

/** Geschäftskund:innen getrennt von den Haushalten: was je Firma im Zeitraum zusammenkam. */
function FirmenAbschnitt({ alle, fenster }: { alle: VerwalteteBestellung[]; fenster: Fenster }) {
  const { t } = useTranslation('verwaltung')
  const loc = useLocale()
  const firmen = jeFirma(alle.filter((x) => inSpanne(x.liefertag, fenster.jetzt)))
  if (firmen.length === 0) return null
  const zahl = zahlFormat(loc)
  const geld = (n: number) => euro(n, loc)
  return (
    <Diagrammabschnitt
      titel={t('auswertung.firmen.titel')} unter={t('auswertung.firmen.unter')}
      tabelle={{
        kopf: [t('auswertung.firmen.name'), t('auswertung.mass.bestellungen'), t('auswertung.mass.stueck'), t('auswertung.mass.umsatz')],
        zeilen: firmen.map((f) => [f.name || '–', zahl(f.bestellungen), zahl(f.stueck), geld(f.umsatz)]),
      }}
    >
      <Balkenliste zeilen={firmen.map((f) => ({ id: f.id, name: f.name || '–', wert: f.umsatz, text: `${geld(f.umsatz)} · ${t('auswertung.firmen.zeile', { bestellungen: zahl(f.bestellungen), stueck: zahl(f.stueck) })}` }))} />
    </Diagrammabschnitt>
  )
}

/** Ein Gebäck im Detail: Verlauf, Wochentage und wie viel vom Kontingent im Schnitt weggeht. */
function GebaeckDetail({ name, jeLiefertag, kontingent, saeulen, tage, schliessen }: {
  name: string
  jeLiefertag: number
  kontingent: number | undefined
  saeulen: Saeule[]
  tage: ReturnType<typeof wochentage>
  schliessen: () => void
}) {
  const { t } = useTranslation('verwaltung')
  const loc = useLocale()
  const zahl = zahlFormat(loc)
  const reihe: Reihe[] = [{ name, farbe: FARBEN.eins }]
  return (
    <div className="gebaeck-detail">
      <div className="diagramm-kopf">
        <h4>{name}</h4>
        <button type="button" className="link-knopf" onClick={schliessen}>{t('auswertung.gebaeck.schliessen')}</button>
      </div>
      {kontingent !== undefined && kontingent > 0 && (
        <p className="meter-zeile">
          <span>{t('auswertung.gebaeck.kontingent', { schnitt: zahl(jeLiefertag), kontingent: zahl(kontingent) })}</span>
          <Meter anteil={jeLiefertag / kontingent} beschriftung={t('auswertung.gebaeck.kontingentKurz')} />
          <span className="meter-zahl">{prozent(jeLiefertag / kontingent)}</span>
        </p>
      )}
      <Saeulen saeulen={saeulen} reihen={reihe} format={zahl} beschriftung={t('auswertung.gebaeck.verlauf', { name })} />
      <h4>{t('auswertung.gebaeck.nachTag')}</h4>
      <Saeulen
        saeulen={tage.map((w) => {
          const d = new Date(2026, 10, 1 + w.wochentag)
          return { kurz: wochentagKurz(d, loc), lang: t('auswertung.gebaeck.tagLang', { tag: wochentag(d, loc) }), werte: [w.stueckSchnitt] }
        })}
        reihen={reihe} format={zahl} beschriftung={t('auswertung.gebaeck.nachTag')}
      />
    </div>
  )
}

