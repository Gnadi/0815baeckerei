import { createContext, useContext } from 'react'

/** Logo und Akzentfarbe der Bäckerei, deren Seiten gerade offen sind (BaeckereiApp). */
export interface AuftrittWerte {
  logoUrl: string | null
  farbe: string | null
}

export const AuftrittKontext = createContext<AuftrittWerte>({ logoUrl: null, farbe: null })
export const useAuftritt = () => useContext(AuftrittKontext)
