import { Analytics } from '@vercel/analytics/react'
import { LazyMotion, MotionConfig } from 'motion/react'
import { StrictMode, type ReactNode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { I18nextProvider } from 'react-i18next'
import { BrowserRouter } from 'react-router'
import { registerSW } from 'virtual:pwa-register'
import { Fehlergrenze } from './components/Fehlergrenze'
import './fonts/schriften.css'
import { browserSprache, erstelleI18n, merkeSprache } from './i18n'
import { wendeGroesseAn } from './lib/anzeigeGroesse'
import { zielAus } from './lib/ziel'
import './styles.css'

registerSW({ immediate: true })

const ladeFeatures = () => import('./motion-features').then((m) => m.default)

const ziel = zielAus(window.location.hostname, window.location.pathname)
const sprache = browserSprache()
const i18n = erstelleI18n(sprache)
merkeSprache(sprache)
wendeGroesseAn()

// Erst die passende Seite laden, dann rendern: so bleibt der vorgerenderte Inhalt bzw.
// der leere Zettel aus index.html stehen, bis React übernimmt – ohne Lade-Flackern.
let seite: ReactNode
let basis = ''
if (ziel.art === 'baeckerei') {
  // Die Seite der Bäckerei schon anfragen, während der Zettel noch lädt: Firestore und die
  // Oberfläche laden so gleichzeitig statt nacheinander (ladeBaeckereiSeite merkt sich die Antwort).
  if (!ziel.demo) import('./services/baeckereien').then((s) => s.ladeBaeckereiSeite(ziel.slug)).catch(() => {})
  const { default: BaeckereiApp } = await import('./seiten/BaeckereiApp')
  seite = <BaeckereiApp ziel={ziel} />
  basis = ziel.basis
} else {
  const { default: Plattform } = await import('./seiten/Plattform')
  seite = <Plattform />
}

const app = (
  <StrictMode>
    <I18nextProvider i18n={i18n}>
      <LazyMotion features={ladeFeatures} strict>
        <MotionConfig reducedMotion="user">
          <Fehlergrenze>
            <BrowserRouter basename={basis || undefined}>{seite}</BrowserRouter>
          </Fehlergrenze>
        </MotionConfig>
      </LazyMotion>
    </I18nextProvider>
    <Analytics />
  </StrictMode>
)

// Die vorgerenderte Startseite (Deutsch, scripts/prerender.mjs) übernehmen statt neu zeichnen:
// Würde React sie ersetzen, zählte der Browser die Überschrift als neues größtes Element, und
// der Largest Contentful Paint käme erst nach dem ganzen JavaScript. In jeder anderen Lage
// (andere Seite, Englisch, Bäckerei) passt das HTML nicht und die Seite wird neu aufgebaut.
const vorab = document.querySelector('.vorab-landing')
if (vorab && ziel.art === 'plattform' && window.location.pathname === '/' && i18n.language === 'de') {
  hydrateRoot(vorab, app)
} else {
  createRoot(document.getElementById('root')!).render(app)
}
