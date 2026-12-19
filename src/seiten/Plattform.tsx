import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router'
import { mitTexten } from '../i18n'
import Landing from './Landing'

// Registrierung und Anmeldung brauchen Firebase; die Startseite nicht.
const Registrieren = lazy(() => mitTexten(['konto'], () => import('../konto/Registrieren')))
const AnmeldenPlattform = lazy(() => mitTexten(['konto'], () => import('../konto/AnmeldenPlattform')))
const Impressum = lazy(() => mitTexten(['recht'], () => import('./Recht').then((m) => ({ default: m.PlattformImpressum }))))
const Datenschutz = lazy(() => mitTexten(['recht'], () => import('./Recht').then((m) => ({ default: () => <m.Datenschutz /> }))))
const Nutzungsbedingungen = lazy(() => mitTexten(['recht'], () => import('./Recht').then((m) => ({ default: m.Nutzungsbedingungen }))))
const Auftragsverarbeitung = lazy(() => mitTexten(['recht'], () => import('./Recht').then((m) => ({ default: m.Auftragsverarbeitung }))))

/** Die Hauptdomain: Startseite, Registrierung, Weg zur Anmeldung. */
export default function Plattform() {
  return (
    <Suspense fallback={null}>
      <Routes>
        <Route path="/registrieren" element={<Registrieren />} />
        <Route path="/anmelden" element={<AnmeldenPlattform />} />
        <Route path="/impressum" element={<Impressum />} />
        <Route path="/datenschutz" element={<Datenschutz />} />
        <Route path="/nutzungsbedingungen" element={<Nutzungsbedingungen />} />
        <Route path="/auftragsverarbeitung" element={<Auftragsverarbeitung />} />
        <Route path="*" element={<Landing />} />
      </Routes>
    </Suspense>
  )
}
