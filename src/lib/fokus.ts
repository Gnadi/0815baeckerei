import { useEffect, useRef } from 'react'

/**
 * Wechselt eine Seite ihren Inhalt ohne neue Adresse (Bearbeiten, Pausieren), bliebe der Fokus auf einem
 * verschwundenen Knopf und fiele auf `body`: Wer mit Screenreader oder Tastatur unterwegs ist, müsste von oben
 * neu suchen. Nach jedem Wechsel von `wert` (nicht beim ersten Anzeigen) bekommt deshalb die passende Stelle den Fokus.
 * `ziel` ist ein CSS-Selektor; was nicht von sich aus fokussierbar ist (eine Überschrift), wird es dafür.
 */
export function useFokusNachWechsel(wert: unknown, ziel: string | (() => string)) {
  const erster = useRef(true)
  useEffect(() => {
    if (erster.current) { erster.current = false; return }
    const el = document.querySelector(typeof ziel === 'function' ? ziel() : ziel)
    if (!(el instanceof HTMLElement)) return
    if (el.tabIndex < 0 && !el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1')
    el.focus()
    // Nur auf den Wechsel reagieren: `ziel` ist oft eine neue Funktion je Render und ergibt sich aus `wert`.
  }, [wert])
}
