import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import type { Ziel } from '../lib/ziel'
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
  )
}
