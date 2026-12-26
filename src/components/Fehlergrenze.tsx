import { Component, type ErrorInfo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

/** Meldet einen Absturz an /api/fehler (api/fehler.ts). Fehlschläge sind egal: Die Meldung ist nur ein Hinweis. */
function melde(fehler: unknown, info?: ErrorInfo) {
  try {
    const f = fehler as Error
    const daten = JSON.stringify({
      meldung: String(f?.message ?? fehler),
      stelle: `${f?.stack ?? ''}\n${info?.componentStack ?? ''}`.slice(0, 2000),
      pfad: window.location.pathname,
    })
    navigator.sendBeacon?.('/api/fehler', new Blob([daten], { type: 'application/json' }))
  } catch { /* nichts zu tun */ }
}

function Absturz() {
  const { t } = useTranslation('common')
  return (
    <main className="absturz" role="alert">
      <h1>{t('absturz.titel')}</h1>
      <p>{t('absturz.text')}</p>
      <button type="button" className="knopf" onClick={() => window.location.reload()}>{t('absturz.neuLaden')}</button>
    </main>
  )
}

/**
 * Fängt Renderfehler ab: Statt einer weißen Seite sehen Kundschaft und Bäckerei eine Meldung mit „Neu laden“,
 * und der Fehler kommt im Log an. Rendert sonst nur die Kinder, ändert also nichts am vorgerenderten HTML.
 */
export class Fehlergrenze extends Component<{ children: ReactNode }, { kaputt: boolean }> {
  state = { kaputt: false }

  static getDerivedStateFromError() {
    return { kaputt: true }
  }

  componentDidCatch(fehler: unknown, info: ErrorInfo) {
    melde(fehler, info)
  }

  render() {
    return this.state.kaputt ? <Absturz /> : this.props.children
  }
}
