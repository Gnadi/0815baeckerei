// Nur für den Build: rendert die Startseite der Plattform einmal zu statischem HTML (Deutsch).
// Derselbe Baum wie in main.tsx (Plattform mit ihrer Suspense-Grenze), damit der Browser das
// HTML übernehmen kann (hydrateRoot), statt es neu zu zeichnen.
import { domMax, LazyMotion, MotionConfig } from 'motion/react'
import { renderToString } from 'react-dom/server'
import { I18nextProvider } from 'react-i18next'
import { MemoryRouter } from 'react-router'
import { erstelleI18n } from './i18n'
import Plattform from './seiten/Plattform'

export function render(): string {
  return renderToString(
    <I18nextProvider i18n={erstelleI18n('de')}>
      <LazyMotion features={domMax}>
        <MotionConfig reducedMotion="user">
          <MemoryRouter initialEntries={['/']}><Plattform /></MemoryRouter>
        </MotionConfig>
      </LazyMotion>
    </I18nextProvider>,
  )
}
