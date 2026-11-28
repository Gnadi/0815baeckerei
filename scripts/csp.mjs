// Content-Security-Policy der Seite. Sie steht als <meta> in dist/index.html (scripts/prerender.mjs),
// weil der Hash des Inline-Skripts in index.html von der Hauptdomain abhängt, die erst beim Build
// feststeht. frame-ancestors geht nur als Header und steht deshalb in vercel.json.
import { createHash } from 'node:crypto'

/** sha256-Quellen für die Inline-Skripte einer HTML-Seite. */
export function skriptHashes(html) {
  return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`)
}

/**
 * Was die Seite laden darf: eigene Skripte, Firebase (Firestore, Auth, Functions, Storage),
 * Logos aus Storage und – nur mit Schlüssel – reCAPTCHA für App Check.
 */
export function cspFuer(env, hashes) {
  const recaptcha = env.VITE_RECAPTCHA_ENTERPRISE_KEY ? ['https://www.google.com/recaptcha/', 'https://www.gstatic.com/recaptcha/'] : []
  // Gegen die Emulatoren (vite build --mode emulator) laufen alle Dienste auf dem Rechner.
  const emulator = env.VITE_USE_EMULATOR === 'true' ? ['http://127.0.0.1:*', 'http://localhost:*'] : []
  const richtlinie = {
    'default-src': ["'self'"],
    'script-src': ["'self'", ...hashes, ...recaptcha],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:', 'https://firebasestorage.googleapis.com', ...emulator],
    'font-src': ["'self'"],
    'connect-src': ["'self'", 'https://*.googleapis.com', 'https://*.cloudfunctions.net', ...recaptcha, ...emulator],
    'frame-src': recaptcha.length ? ['https://www.google.com/recaptcha/', 'https://recaptcha.google.com/recaptcha/'] : ["'none'"],
    'worker-src': ["'self'"],
    'manifest-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
  }
  return Object.entries(richtlinie).map(([k, v]) => `${k} ${v.join(' ')}`).join('; ')
}
