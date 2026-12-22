// `scrollIntoView({ behavior: 'smooth' })` überstimmt die CSS-Regel für reduzierte Bewegung. Wer im System
// „Bewegung reduzieren“ eingeschaltet hat, springt deshalb ohne Gleiten.
export function sanft(): ScrollBehavior {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
}

/** Scrollt zu einem Element und setzt den Fokus darauf, ohne dass der Browser ein zweites Mal springt. */
export function springeZu(el: Element | null, block: ScrollLogicalPosition = 'start') {
  if (!(el instanceof HTMLElement)) return
  el.scrollIntoView({ behavior: sanft(), block })
  el.focus({ preventScroll: true })
}
