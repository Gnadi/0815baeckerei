import { lazy, Suspense, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { AuftrittKontext, type AuftrittWerte } from '../components/auftritt'
import { DEMO_BAECKEREI } from '../demo/demoDaten'
import { Navigate, Route, Routes } from 'react-router'
import { baeckereiUrl, type Ziel } from '../lib/ziel'
import { ShopSeite } from '../shop/ShopSeite'

// Die Verwaltung braucht Firebase Auth und mehr; Kund:innen laden sie nie.
const Verwaltung = lazy(() => import('../verwaltung/Verwaltung'))
// Die Seite hinter dem Link in der Bestätigungs-E-Mail.
const BestellungSeite = lazy(() => import('../shop/BestellungSeite'))
// Die Seite hinter dem Abo-Link.
const AboSeite = lazy(() => import('../shop/AboSeite'))
const ImpressumSeite = lazy(() => import('../shop/ImpressumSeite'))
// Die Seite hinter dem Einladungslink ins Team.
const EinladungSeite = lazy(() => import('../konto/EinladungSeite'))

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
      <Route path="/einladung" element={ziel.demo ? <Navigate to="/" replace /> : <Suspense fallback={null}><EinladungSeite /></Suspense>} />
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
        if (aktiv && b) setWerte({ logoUrl: b.logoUrl, farbe: b.farbe })
      })
      .catch(() => {})
    return () => { aktiv = false }
  }, [slug, basis, demo])
  return (
    <AuftrittKontext.Provider value={werte}>
      <div className="baeckerei" style={werte.farbe ? ({ '--akzent': werte.farbe } as CSSProperties) : undefined}>{children}</div>
    </AuftrittKontext.Provider>
  )
}
