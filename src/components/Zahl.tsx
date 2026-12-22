import { animate, useMotionValue, useReducedMotion, useTransform, m } from 'motion/react'
import { useEffect } from 'react'
import { useLocale } from '../i18n/useFormat'
import { euro } from '../shared/format'

/** Euro-Betrag, der weich zum neuen Wert hochzählt. */
export function Zahl({ wert }: { wert: number }) {
  const loc = useLocale()
  const mv = useMotionValue(wert)
  const text = useTransform(mv, (v) => euro(Math.round(v * 100) / 100, loc))
  // Das imperative animate() beachtet MotionConfig nicht: Bei reduzierter Bewegung steht der Betrag sofort da.
  const ruhig = useReducedMotion()
  useEffect(() => {
    if (ruhig) { mv.set(wert); return }
    const c = animate(mv, wert, { duration: 0.5, ease: 'easeOut' })
    return () => c.stop()
  }, [mv, wert, ruhig])
  return <m.span>{text}</m.span>
}
