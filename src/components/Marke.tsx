import { useId } from 'react'
import { useAuftritt } from './auftritt'

/**
 * Das Zeichen der Semmelpost: eine Briefmarke mit gezackten Rändern und einer
 * Kaisersemmel darauf. Die Icons in public/ sind dieselbe Zeichnung (semmelpost-icon.svg).
 */
export function Briefmarke({ className, bild }: { className?: string; bild?: string | null }) {
  const id = useId()
  // Ohne ausdrückliches Bild das Logo der Bäckerei, deren Seiten offen sind (sonst die Semmel).
  const { logoUrl } = useAuftritt()
  const logo = bild === undefined ? logoUrl : bild
  // Das Logo einer Bäckerei steht frei und groß, nicht klein in einer Briefmarke: Es ist das Gesicht
  // der Bäckerei. Die Marke mit der Semmel bleibt das Zeichen der Plattform, wo es kein Logo gibt.
  if (logo) return <img src={logo} alt="" className={`logo-bild ${className ?? ''}`} />
  const zacken: [number, number][] = []
  for (let x = 4; x <= 60; x += 8) zacken.push([x, 0], [x, 72])
  for (let y = 4; y <= 68; y += 8) zacken.push([0, y], [64, y])
  return (
    <svg viewBox="0 0 64 72" className={`briefmarke ${className ?? ''}`} aria-hidden>
      <defs>
        <mask id={id}>
          <rect width="64" height="72" fill="#fff" />
          {zacken.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2.6" fill="#000" />)}
        </mask>
      </defs>
      <rect width="64" height="72" fill="#fffdf7" mask={`url(#${id})`} />
      <rect x="7" y="7" width="50" height="58" fill="none" stroke="var(--stempel)" strokeWidth="1.6" />
      <g style={{ filter: 'url(#krakel)' }}>
        <circle cx="32" cy="36" r="17" fill="var(--kruste-hell)" stroke="var(--tusche)" strokeWidth="2" />
        {[0, 72, 144, 216, 288].map((w) => (
          <path key={w} d="M32 36q-6-6-3.4-15" fill="none" stroke="var(--tusche)" strokeWidth="1.8" strokeLinecap="round" transform={`rotate(${w} 32 36)`} />
        ))}
      </g>
    </svg>
  )
}

/** Zeichen und Schriftzug, z. B. im Kopf der Startseite. */
export function Marke({ className }: { className?: string }) {
  return (
    <span className={`marke ${className ?? ''}`}>
      <Briefmarke className="marke-zeichen" />
      <span>Semmelpost</span>
    </span>
  )
}
