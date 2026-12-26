import type { Einstellungen, Produkt, Warenkorb } from './typen'

const cent = (n: number) => Math.round(n * 100) / 100

/**
 * Summen eines Warenkorbs. Unbekannte Produkte und Mengen unter 1 zählen nicht –
 * der Korb kommt aus dem Browser; die Function bestellen rechnet mit den Preisen der veröffentlichten Seite nach.
 */
export function summen(korb: Warenkorb, produkte: Produkt[], e: Pick<Einstellungen, 'liefergebuehr' | 'gratisAb'>) {
  const nachId = new Map(produkte.map((p) => [p.id, p]))
  let zwischensumme = 0
  let stueck = 0
  for (const [id, menge] of Object.entries(korb)) {
    const p = nachId.get(id)
    if (!p || !Number.isInteger(menge) || menge <= 0) continue
    zwischensumme += p.preis * menge
    stueck += menge
  }
  zwischensumme = cent(zwischensumme)
  const gratis = e.gratisAb !== null && zwischensumme >= e.gratisAb
  const lieferung = stueck === 0 || gratis ? 0 : e.liefergebuehr
  return { zwischensumme, lieferung, gesamt: cent(zwischensumme + lieferung), stueck }
}

/** Kurze, gut vorlesbare Nummer ohne verwechselbare Zeichen (0/O, 1/I). */
export function bestellnummer(zufall: () => number = Math.random): string {
  const zeichen = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let s = ''
  for (let i = 0; i < 6; i++) s += zeichen[Math.floor(zufall() * zeichen.length)]
  return `${s.slice(0, 3)}-${s.slice(3)}`
}
