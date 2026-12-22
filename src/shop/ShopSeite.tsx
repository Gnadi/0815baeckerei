import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Briefmarke } from '../components/Marke'
import { Anzeigeleiste } from '../components/Anzeigeleiste'
import { DEMO_BAECKEREI, DEMO_LETZTES_MAL, demoBelegung } from '../demo/demoBaeckerei'
import type { Belegung, BestellAnsicht, BestellEingabe, Lieferdaten } from '../shared/bestellung'
import { tagSchluessel } from '../shared/zeit'
import { plattformUrl } from '../lib/ziel'
import { grundAusNachricht } from '../services/fehlergrund'
import type { BaeckereiSeite, Warenkorb } from '../shared/typen'
import { Zettel } from './Zettel'

type Wieder = { korb: Warenkorb; daten: Partial<Lieferdaten> }
type Zustand = { art: 'laden' } | { art: 'fehlt' } | { art: 'fehler' } | { art: 'da'; b: BaeckereiSeite; wieder?: Wieder }

// Bestellen, Belegung und Fehlercodes brauchen Firebase; sie werden erst geladen, wenn sie
// gebraucht werden, damit der Zettel schnell da ist.
const bestellen = async (eingabe: BestellEingabe) => (await import('../services/bestellungen')).bestellen(eingabe)
const fehlerCode = (f: unknown) => {
  const c = (f as { code?: string; message?: string })
  // Functions melden den Grund als Nachricht (functions/src/index.ts), Netzfehler als Code.
  if (c.code === 'functions/unavailable' || c.code === 'functions/internal') return c.code
  return grundAusNachricht(c.message)
}

/**
 * „Wieder bestellen“ (?wieder=<id>&k=<schlüssel> aus der Bestätigungs-E-Mail): die frühere
 * Bestellung holen und den Schlüssel gleich wieder aus der Adresszeile nehmen, damit er nicht
 * im Verlauf oder in einem geteilten Link landet. Klappt es nicht, gibt es einen leeren Zettel.
 */
async function ladeWieder(): Promise<Wieder | undefined> {
  const q = new URLSearchParams(window.location.search)
  const id = q.get('wieder')
  const k = q.get('k')
  if (!id || !k) return undefined
  q.delete('wieder')
  q.delete('k')
  window.history.replaceState(null, '', `${window.location.pathname}${q.size ? `?${q}` : ''}${window.location.hash}`)
  try {
    const a: BestellAnsicht = await (await import('../services/bestellungen')).bestellungAnsehen(id, k)
    return {
      korb: Object.fromEntries(a.positionen.map((p) => [p.id, p.menge])),
      // Ist die Bestellung schon länger her, kommen Name und Adresse nicht mehr mit (LINK_PERSONENDATEN_TAGE);
      // dann bleibt, was der Browser selbst gemerkt hat, statt mit leeren Feldern überschrieben zu werden.
      daten: a.ohnePersonendaten ? { zeit: a.zeit, zahlung: a.zahlung } : {
        name: a.name, strasse: a.adresse.strasse, hausnummer: a.adresse.hausnummer, stock: a.adresse.stock,
        plz: a.adresse.plz, hinweis: a.hinweis, zeit: a.zeit, zahlung: a.zahlung,
      },
    }
  } catch (f) {
    console.error('Frühere Bestellung nicht geladen', f)
    return undefined
  }
}

// Einmal je Seitenaufruf: ladeWieder nimmt die Parameter sofort aus der Adresszeile. Unter StrictMode
// läuft der Effekt im Dev-Server zweimal, und der zweite Lauf fände sonst nichts mehr; dasselbe beim
// „Nochmal versuchen“ nach einem Ladefehler.
let wiederLauf: Promise<Wieder | undefined> | undefined
const ladeWiederEinmal = () => (wiederLauf ??= ladeWieder())

export function ShopSeite({ slug, demo }: { slug: string; demo: boolean }) {
  const { t } = useTranslation('shop')
  const [zustand, setZustand] = useState<Zustand>(() => (demo ? { art: 'da', b: DEMO_BAECKEREI } : { art: 'laden' }))
  const [versuch, setVersuch] = useState(0)

  useEffect(() => {
    if (demo) return
    let aktiv = true
    setZustand({ art: 'laden' })
    Promise.all([import('../services/baeckereien').then(({ ladeBaeckereiSeite }) => ladeBaeckereiSeite(slug)), ladeWiederEinmal()])
      .then(([b, wieder]) => { if (aktiv) setZustand(b ? { art: 'da', b, wieder } : { art: 'fehlt' }) })
      .catch((fehler: unknown) => {
        console.error('Bäckerei konnte nicht geladen werden', fehler)
        if (aktiv) setZustand({ art: 'fehler' })
      })
    return () => { aktiv = false }
  }, [slug, demo, versuch])

  useEffect(() => {
    if (zustand.art === 'da') document.title = `${zustand.b.name} · Semmelpost`
  }, [zustand])

  if (zustand.art === 'da') {
    const b = zustand.b
    const belegung = demo
      ? demoBelegung
      : async (tag: Date): Promise<Belegung> => (await import('../services/bestellungen')).ladeBelegung(b.id, tagSchluessel(tag))
    return (
      <Zettel
        b={b}
        belegung={belegung}
        bestellen={demo ? undefined : bestellen}
        fehlerCode={fehlerCode}
        demo={demo}
        letztesMalDemo={demo ? DEMO_LETZTES_MAL : undefined}
        wieder={zustand.wieder}
      />
    )
  }

  return (
    <>
    <main className="tisch">
      <section className="zettel zettel-leer" aria-busy={zustand.art === 'laden'}>
        <Briefmarke className="leer-marke" />
        {zustand.art === 'laden' && <p className="hand kuli">{t('laden')}</p>}
        {zustand.art === 'fehlt' && (
          <>
            <h1>{t('fehlt.titel')}</h1>
            <p className="unterzeile">{t('fehlt.text')}</p>
            <p><a className="knopf" href={plattformUrl(window.location)}>{t('fehlt.zurueck')}</a></p>
          </>
        )}
        {zustand.art === 'fehler' && (
          <>
            <h1>{t('fehler.titel')}</h1>
            <p className="unterzeile">{t('fehler.text')}</p>
            <p><button type="button" className="knopf" onClick={() => setVersuch((v) => v + 1)}>{t('fehler.nochmal')}</button></p>
          </>
        )}
      </section>
    </main>
    <Anzeigeleiste />
    </>
  )
}
