import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router'
import { mitTexten } from '../i18n'
import Landing from './Landing'

// Registrierung und Anmeldung brauchen Firebase; die Startseite nicht.
const Registrieren = lazy(() => mitTexten(['konto'], () => import('../konto/Registrieren')))
const AnmeldenPlattform = lazy(() => mitTexten(['konto'], () => import('../konto/AnmeldenPlattform')))

/** Die Hauptdomain: Startseite, Registrierung, Weg zur Anmeldung. */
export default function Plattform() {
  return (
    <Suspense fallback={null}>
      <Routes>
        <Route path="/registrieren" element={<Registrieren />} />
        <Route path="/anmelden" element={<AnmeldenPlattform />} />
        <Route path="*" element={<Landing />} />
      </Routes>
    </Suspense>
  )
}
