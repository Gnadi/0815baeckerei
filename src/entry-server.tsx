// Nur für den Build: rendert die Startseite der Plattform einmal zu statischem HTML (Deutsch).
import { domMax, LazyMotion, MotionConfig } from 'motion/react'
import { renderToString } from 'react-dom/server'
import { I18nextProvider } from 'react-i18next'
import { erstelleI18n } from './i18n'
import Landing from './seiten/Landing'

export function render(): string {
  return renderToString(
    <I18nextProvider i18n={erstelleI18n('de')}>
      <LazyMotion features={domMax}>
        <MotionConfig reducedMotion="user">
          <Landing />
        </MotionConfig>
      </LazyMotion>
    </I18nextProvider>,
  )
}
