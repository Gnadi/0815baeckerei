import type { ReactNode } from 'react'
import { Briefmarke } from '../components/Marke'
import { Sprachwahl } from '../components/Sprachwahl'

/** Ein schmaler Zettel für Formulare (Registrierung, Anmeldung). */
export function Seitenblatt({ children, kopf }: { children: ReactNode; kopf?: ReactNode }) {
  return (
    <>
      <main className="tisch">
        <section className="zettel formular">
          <span className="klebestreifen rechts" aria-hidden />
          <div className="formular-kopf">
            <Briefmarke className="marke-zeichen" />
            {kopf}
          </div>
          {children}
        </section>
      </main>
      <footer className="fuss"><Sprachwahl /></footer>
    </>
  )
}
