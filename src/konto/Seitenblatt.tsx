import type { ReactNode } from 'react'
import { Groessenwahl } from '../components/Groessenwahl'
import { Briefmarke } from '../components/Marke'
import { Sprachwahl } from '../components/Sprachwahl'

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
      <main className="tisch">
        {reiter}
        <section className={`zettel formular ${breit ? 'breit' : ''}`}>
          <span className="klebestreifen rechts" aria-hidden />
          <div className="formular-kopf">
            <Briefmarke className="marke-zeichen" />
            <div className="kopf-rechts">
              {kopf}
              <Groessenwahl />
            </div>
          </div>
          {children}
        </section>
      </main>
      <footer className="fuss"><Sprachwahl /></footer>
    </>
  )
}
