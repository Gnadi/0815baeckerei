import { useEffect, useState } from 'react'
import { istReserviert, istSlug } from '../shared/subdomain'

/** Was sich ohne Server über eine Adresse sagen lässt, und „wird gerade gefragt“. */
export type AdressGrund = 'leer' | 'pruefen' | 'ungueltig' | 'reserviert'

/**
 * Ob eine Adresse (Subdomain) zu haben ist, während jemand tippt: Form und reservierte Namen sofort, den Server
 * erst 400 ms nach dem letzten Zeichen und nur für die jüngste Eingabe. Gebraucht beim Registrieren und beim
 * Adresswechsel. `vorab` beantwortet Sonderfälle ohne Server (z. B. „die eigene Adresse“). `frage` und `vorab`
 * dürfen sich nur mit `kennung` ändern – so bleibt der Effekt ohne Funktionen in den Abhängigkeiten.
 */
export function useAdressStand<A extends string>(
  adresse: string,
  frage: (s: string) => Promise<A>,
  vorab: (s: string) => A | null = () => null,
  kennung = '',
): AdressGrund | A {
  const [stand, setStand] = useState<AdressGrund | A>('leer')
  useEffect(() => {
    const s = adresse.trim()
    if (!s) return setStand('leer')
    const sonder = vorab(s)
    if (sonder) return setStand(sonder)
    if (!istSlug(s)) return setStand('ungueltig')
    if (istReserviert(s)) return setStand('reserviert')
    setStand('pruefen')
    let aktiv = true
    const zeit = setTimeout(() => {
      frage(s)
        .then((x) => { if (aktiv) setStand(x) })
        .catch((f: unknown) => { console.warn('Adresse nicht geprüft', f); if (aktiv) setStand('leer') })
    }, 400)
    return () => { aktiv = false; clearTimeout(zeit) }
    // frage und vorab hängen nur an kennung (siehe oben).
  }, [adresse, kennung])
  return stand
}
