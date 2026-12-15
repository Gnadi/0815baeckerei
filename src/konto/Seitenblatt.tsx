import type { ReactNode } from 'react'
import { Kopfleiste } from '../components/Kopfleiste'
import { Briefmarke } from '../components/Marke'

interface Props {
  children: ReactNode
  kopf?: ReactNode
  /** Registerreiter über dem Blatt (Verwaltung). */
  reiter?: ReactNode
  /** Volle Breite statt schmalem Formular (Sortiment, Lieferung). */
  breit?: boolean
}

/** Ein Zettel für Formulare: Registrierung, Anmeldung, Verwaltung. */
export function Seitenblatt({ children, kopf, reiter, breit }: Props) {
  return (
    <>
      <Kopfleiste />
      <main className="tisch">
        {reiter}
        <section className={`zettel formular ${breit ? 'breit' : ''}`}>
          <span className="klebestreifen rechts" aria-hidden />
          <div className="formular-kopf">
            <Briefmarke className="marke-zeichen" />
            {kopf}
          </div>
          {children}
        </section>
      </main>
    </>
  )
}
