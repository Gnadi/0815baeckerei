import type { TFunction } from 'i18next'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { adresseVon } from '../lib/ziel'
import { ladeBaeckereiSeite } from '../services/baeckereien'
import type { VerwalteteBaeckerei } from '../services/pruefeBaeckerei'
import { ANLAESSE_DRUCK, anlassWerte, type Anlass, type AnlassEingabe } from '../shared/anlaesse'
import { kanalKurz } from '../shared/kanaele'
import { locale, uhr, wochentagKurz } from '../shared/format'
import { lieferzeit, naechsteLiefertage, tageKurz } from '../shared/liefertage'
import type { BaeckereiSeite } from '../shared/typen'
import { wandzeit } from '../shared/zeit'
import { Flyer } from './Flyer'
import { Kalender } from './Kalender'
import { MailVorlage } from './MailVorlage'
import { Social } from './Social'

/**
 * Was alle Werbeformen gemeinsam brauchen: die veröffentlichte Seite, den gewählten Anlass und den
 * Text dazu. So bleibt der Text beim Wechsel zwischen Drucken und Social Media stehen.
 */
export interface WerbungsInhalt {
  seite: BaeckereiSeite
  /**
   * Übersetzt in der Sprache, die oben gewählt ist. Wer auf Deutsch umschaltet, will die Vorlagen auf Deutsch;
   * die Sprache der veröffentlichten Seite ist dafür kein guter Ersatz.
   */
  f: TFunction<'verwaltung'>
  loc: string
  adresse: string
  /** „Sa, So · 6:00–9:00“ */
  wann: string
  /** „bis 18 Uhr am Vortag“ */
  schluss: string
  anlass: Anlass
  eingabe: AnlassEingabe
  werte: Record<string, string>
  fehlt: 'urlaub' | 'produkt' | 'google' | null
  /** „Folgt uns: instagram.com/…“ für Flyer, leer ohne Kanäle. */
  folgen: string
  titelText: string
  textText: string
  waehleAnlass: (a: Anlass) => void
  setzeEingabe: (e: AnlassEingabe) => void
  setzeTitel: (t: string) => void
  setzeText: (t: string) => void
}

type Bereich = 'drucken' | 'social' | 'mail' | 'kalender'

/** Der Reiter „Werbung“: Kalender, Drucken, Social Media, E-Mail. Alles zeigt nur, was ohnehin öffentlich ist. */
export function Werbung({ b }: { b: VerwalteteBaeckerei }) {
  const { t, i18n } = useTranslation('verwaltung')
  const [seite, setSeite] = useState<BaeckereiSeite | null | 'fehler'>(null)
  const [bereich, setBereich] = useState<Bereich>('drucken')
  const [anlass, setAnlass] = useState<Anlass>('allgemein')
  const [eingabe, setEingabe] = useState<AnlassEingabe>({})
  const [titel, setTitel] = useState<string | null>(null)
  const [text, setText] = useState<string | null>(null)
  // Aus dem Kalender: welcher Beitrag unter „Social Media“ gemeint ist (ein Fest oder der Urlaub).
  const [ziel, setZiel] = useState<string | null>(null)

  useEffect(() => {
    let aktiv = true
    ladeBaeckereiSeite(b.slug)
      .then((s) => { if (aktiv) setSeite(s) })
      .catch((f: unknown) => { console.warn('Öffentliche Seite nicht geladen', f); if (aktiv) setSeite('fehler') })
    return () => { aktiv = false }
  }, [b.slug])

  if (seite === null) return <section className="verwaltung-abschnitt erster"><p className="hand kuli">…</p></section>
  if (seite === 'fehler') return <section className="verwaltung-abschnitt erster"><p className="fehlermeldung">{t('flyer.fehler')}</p></section>

  const sprache = i18n.resolvedLanguage === 'en' ? 'en' : 'de'
  const f = i18n.getFixedT(sprache, 'verwaltung')
  const loc = locale(sprache)
  const e = seite.einstellungen
  const tage = tageKurz(e.liefertage, (w) => wochentagKurz(new Date(2026, 10, 1 + w), loc))
  const beispiel = naechsteLiefertage(wandzeit(new Date()), e, 1)[0] ?? new Date(2026, 10, 28)
  const { beginn, ende } = lieferzeit(beispiel, e)
  const schluss = e.bestellschluss.tageVorher === 0 ? f('flyer.inhalt.schlussAmTag', { uhr: e.bestellschluss.uhrzeit })
    : f('flyer.inhalt.schlussVorher', { count: e.bestellschluss.tageVorher, uhr: e.bestellschluss.uhrzeit })
  const { werte, fehlt } = anlassWerte(anlass, seite, eingabe, loc)

  // Die Bitte um eine Bewertung gibt es nur digital: Wer zum Drucken wechselt, bekommt wieder den Standard.
  const wechsle = (x: Bereich) => {
    setBereich(x)
    setZiel(null)
    if (x === 'drucken' && !ANLAESSE_DRUCK.includes(anlass)) { setAnlass('allgemein'); setTitel(null); setText(null) }
  }
  const folgen = (['instagram', 'facebook'] as const).filter((k) => seite.kanaele[k]).map((k) => kanalKurz(seite.kanaele[k])).join(' · ')

  const w: WerbungsInhalt = {
    seite, f, loc,
    adresse: adresseVon(b.slug),
    wann: `${tage} · ${uhr(beginn, loc)}–${uhr(ende, loc)}`,
    schluss,
    folgen: folgen ? `${f('flyer.inhalt.folgen')} ${folgen}` : '',
    anlass, eingabe, werte, fehlt,
    titelText: titel ?? f(`flyer.anlaesse.${anlass}.titel`, werte),
    textText: text ?? f(`flyer.anlaesse.${anlass}.text`, { ...werte, schluss }),
    // Mit einem neuen Anlass oder Detail gilt wieder der Textvorschlag.
    waehleAnlass: (a) => { setAnlass(a); setTitel(null); setText(null) },
    setzeEingabe: (x) => { setEingabe(x); setTitel(null); setText(null) },
    setzeTitel: setTitel,
    setzeText: setText,
  }

  return (
    <>
      <nav className="chips werbung-bereiche nicht-drucken" aria-label={t('werbung.bereiche')}>
        {(['kalender', 'drucken', 'social', 'mail'] as Bereich[]).map((x) => (
          <button key={x} type="button" className={bereich === x ? 'aktiv' : ''} aria-pressed={bereich === x} onClick={() => wechsle(x)}>{t(`werbung.${x}`)}</button>
        ))}
      </nav>
      {bereich === 'kalender' ? <Kalender w={w} vorlage={(x) => { w.waehleAnlass(x.anlass); setZiel(x.schluessel); setBereich('social') }} />
        : bereich === 'drucken' ? <Flyer w={w} /> : bereich === 'social' ? <Social w={w} ziel={ziel} baeckereiId={b.id} logoPfad={b.auftritt.symbol ?? b.auftritt.logo} /> : <MailVorlage w={w} />}
    </>
  )
}
