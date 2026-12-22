// Nur für den Build: rendert die Startseite der Plattform einmal zu statischem HTML (Deutsch).
// Derselbe Baum wie in main.tsx (Plattform mit ihrer Suspense-Grenze), damit der Browser das
// HTML übernehmen kann (hydrateRoot), statt es neu zu zeichnen.
import { domAnimation, LazyMotion, MotionConfig } from 'motion/react'
import { renderToString } from 'react-dom/server'
import { I18nextProvider } from 'react-i18next'
import { MemoryRouter } from 'react-router'
import { Fehlergrenze } from './components/Fehlergrenze'
import { erstelleI18n } from './i18n'
import Plattform from './seiten/Plattform'

export function render(): string {
  return renderToString(
    <I18nextProvider i18n={erstelleI18n('de')}>
      <LazyMotion features={domAnimation}>
        <MotionConfig reducedMotion="user">
          <Fehlergrenze>
            <MemoryRouter initialEntries={['/']}><Plattform /></MemoryRouter>
          </Fehlergrenze>
        </MotionConfig>
      </LazyMotion>
    </I18nextProvider>,
  )
}
