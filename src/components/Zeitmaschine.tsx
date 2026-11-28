import { useTranslation } from 'react-i18next'
import { backbeginn, bestellschluss, lieferzeit, naechsteLiefertage } from '../shared/liefertage'
import type { Einstellungen } from '../shared/typen'

const STUNDE = 3_600_000

/** Zeitpunkte rund um den nächsten Liefertag, an denen sich der Zettel anders zeigt. */
export const ZEITPUNKTE: { id: string; zeit: (basis: Date, e: Einstellungen) => Date | null }[] = [
  { id: 'jetzt', zeit: () => null },
  { id: 'vorher', zeit: (b, e) => mitTag(b, e, (tag) => new Date(bestellschluss(tag, e).getTime() - 5 * STUNDE)) },
  { id: 'zu', zeit: (b, e) => mitTag(b, e, (tag) => new Date(bestellschluss(tag, e).getTime() + STUNDE)) },
  { id: 'backstube', zeit: (b, e) => mitTag(b, e, (tag) => new Date(backbeginn(tag, e).getTime() + STUNDE)) },
  { id: 'unterwegs', zeit: (b, e) => mitTag(b, e, (tag) => new Date(lieferzeit(tag, e).beginn.getTime() + 50 * 60_000)) },
  { id: 'danach', zeit: (b, e) => mitTag(b, e, (tag) => new Date(lieferzeit(tag, e).ende.getTime() + STUNDE)) },
]

// Der übernächste Liefertag: beim nächsten kann der Bestellschluss schon bevorstehen oder
// der Vortag noch beim „Guten Appetit“ sein, und dann zeigen zwei Knöpfe dasselbe.
function mitTag(basis: Date, e: Einstellungen, f: (tag: Date) => Date): Date | null {
  const tage = naechsteLiefertage(basis, e, 2)
  const tag = tage[1] ?? tage[0]
  return tag ? f(tag) : null
}

/** Nur in der Demo: den Zettel zu verschiedenen Zeiten rund um einen Liefertag ansehen. */
export function Zeitmaschine({ aktiv, waehle }: { aktiv: string; waehle: (id: string) => void }) {
  const { t } = useTranslation('shop')
  return (
    <div className="zeitmaschine" role="group" aria-label={t('zeitmaschine.label')}>
      <span className="zeitmaschine-label">{t('zeitmaschine.label')}</span>
      {ZEITPUNKTE.map((z) => (
        <button key={z.id} type="button" className={aktiv === z.id ? 'aktiv' : ''} aria-pressed={aktiv === z.id} onClick={() => waehle(z.id)}>
          {t(`zeitmaschine.${z.id}`)}
        </button>
      ))}
    </div>
  )
}
