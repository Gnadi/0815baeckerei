import { lazy, Suspense, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { AuftrittKontext, type AuftrittWerte } from '../components/auftritt'
import { DEMO_BAECKEREI } from '../demo/demoDaten'
import { Navigate, Route, Routes } from 'react-router'
import { baeckereiUrl, type Ziel } from '../lib/ziel'
import { ShopSeite } from '../shop/ShopSeite'
import { mitTexten } from '../i18n'

// Die Verwaltung braucht Firebase Auth und mehr; Kund:innen laden sie nie.
const Verwaltung = lazy(() => mitTexten(['konto', 'verwaltung'], () => import('../verwaltung/Verwaltung')))
// Die Seite hinter dem Link in der Bestätigungs-E-Mail.
const BestellungSeite = lazy(() => import('../shop/BestellungSeite'))
// Die Seite hinter dem Abo-Link.
const AboSeite = lazy(() => import('../shop/AboSeite'))
const ImpressumSeite = lazy(() => import('../shop/ImpressumSeite'))
// Das Bestellblatt für Geschäftskundschaft, hinter ihrem geheimen Link.
const FirmenSeite = lazy(() => mitTexten(['firma'], () => import('../shop/FirmenSeite')))
const FirmenEingang = lazy(() => mitTexten(['firma'], () => import('../shop/FirmenSeite').then((m) => ({ default: m.FirmenEingang }))))
// Die Seite hinter dem Einladungslink ins Team.
// Die Datenschutzerklärung der Plattform, auch unter jeder Bäckerei-Adresse.
const Datenschutz = lazy(() => mitTexten(['recht'], () => import('./Recht').then((m) => ({ default: () => <m.Datenschutz zurueck="/" /> }))))
const EinladungSeite = lazy(() => mitTexten(['konto'], () => import('../konto/EinladungSeite')))

/** Alles unter der Adresse einer Bäckerei: der Zettel unter /, die Verwaltung unter /verwaltung. */
export default function BaeckereiApp({ ziel }: { ziel: Extract<Ziel, { art: 'baeckerei' }> }) {
  return (
    <MitAuftritt slug={ziel.slug} basis={ziel.basis} demo={ziel.demo}>
    <Routes>
      <Route path="/" element={<ShopSeite slug={ziel.slug} demo={ziel.demo} />} />
      {/* Die Demo hat keine Verwaltung: sie läuft ohne Firebase. */}
      <Route path="/verwaltung/*" element={ziel.demo ? <Navigate to="/" replace /> : <Suspense fallback={null}><Verwaltung slug={ziel.slug} /></Suspense>} />
      <Route path="/bestellung/:id" element={ziel.demo ? <Navigate to="/" replace /> : <Suspense fallback={null}><BestellungSeite slug={ziel.slug} /></Suspense>} />
      <Route path="/abo/:id" element={ziel.demo ? <Navigate to="/" replace /> : <Suspense fallback={null}><AboSeite slug={ziel.slug} /></Suspense>} />
      <Route path="/b2b" element={ziel.demo ? <Navigate to="/" replace /> : <Suspense fallback={null}><FirmenEingang slug={ziel.slug} /></Suspense>} />
      <Route path="/b2b/:id" element={ziel.demo ? <Navigate to="/" replace /> : <Suspense fallback={null}><FirmenSeite slug={ziel.slug} /></Suspense>} />
      <Route path="/einladung" element={ziel.demo ? <Navigate to="/" replace /> : <Suspense fallback={null}><EinladungSeite /></Suspense>} />
      <Route path="/datenschutz" element={<Suspense fallback={null}><Datenschutz /></Suspense>} />
      <Route path="/impressum" element={<Suspense fallback={null}><ImpressumSeite slug={ziel.slug} demo={ziel.demo} /></Suspense>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </MitAuftritt>
  )
}

/**
 * Logo und Akzentfarbe der Bäckerei für alle ihre Seiten: Zettel, Bestell-, Abo- und
 * Einladungsseite, Verwaltung. Bis die Seite geladen ist, gilt das Semmelpost-Aussehen.
 */
function MitAuftritt({ slug, basis, demo, children }: { slug: string; basis: string; demo: boolean; children: ReactNode }) {
  const [werte, setWerte] = useState<AuftrittWerte>(demo ? { logoUrl: DEMO_BAECKEREI.logoUrl, farbe: DEMO_BAECKEREI.farbe } : { logoUrl: null, farbe: null })
  useEffect(() => {
    if (demo) return
    // Installiert man den Zettel auf dem Handy, soll er nach der Bäckerei heißen und aussehen.
    setzeKopf('link[rel="manifest"]', 'href', `/api/manifest?slug=${encodeURIComponent(slug)}`)
    let aktiv = true
    import('../services/baeckereien')
      .then(async ({ ladeBaeckereiSeite, weiterleitungVon }) => {
        // Nach einem Adresswechsel leitet die alte Adresse zwölf Monate weiter – mit Pfad und
        // Schlüssel, damit Links aus alten Bestell- und Abo-E-Mails weiter funktionieren.
        const neu = await weiterleitungVon(slug)
        if (neu && aktiv) {
          const { pathname, search, hash } = window.location
          window.location.replace(baeckereiUrl(neu, pathname.slice(basis.length) || '/', window.location) + search + hash)
          return
        }
        const b = await ladeBaeckereiSeite(slug)
        if (!aktiv || !b) return
        setWerte({ logoUrl: b.logoUrl, farbe: b.farbe })
        // iOS liest Symbol und Titel erst beim „Zum Home-Bildschirm“, also reicht es, sie jetzt zu setzen.
        setzeKopf('meta[name="apple-mobile-web-app-title"]', 'content', b.name)
        if (b.symbolUrl) setzeKopf('link[rel="apple-touch-icon"]', 'href', b.symbolUrl)
      })
      // Ohne Logo und Farbe sieht der Kopf nur schlichter aus; die Seite selbst lädt ihre Daten ohnehin noch einmal.
      .catch((f: unknown) => console.warn('Auftritt für den Kopf nicht geladen', f))
    return () => { aktiv = false }
  }, [slug, basis, demo])
  return (
    <AuftrittKontext.Provider value={werte}>
      <div className="baeckerei" style={werte.farbe ? ({ '--akzent': werte.farbe } as CSSProperties) : undefined}>{children}</div>
    </AuftrittKontext.Provider>
  )
}

/**
 * Ändert ein Element im <head> oder legt es an. Im Build fügt vite-plugin-pwa den Manifest-Link
 * ein, im Dev-Server nicht – dort entsteht er hier.
 */
function setzeKopf(selektor: string, attribut: string, wert: string) {
  let el = document.head.querySelector(selektor)
  if (!el) {
    const [, tag, name, art] = selektor.match(/^(\w+)\[(\w+)="([^"]+)"\]$/) ?? []
    if (!tag) return
    el = document.createElement(tag)
    el.setAttribute(name, art)
    document.head.append(el)
  }
  el.setAttribute(attribut, wert)
}
