import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
// @ts-expect-error – reines JavaScript für das Build-Skript, ohne Typen.
import { cspFuer, skriptHashes } from '../scripts/csp.mjs'

describe('Content-Security-Policy', () => {
  it('erlaubt genau die Inline-Skripte der Seite', () => {
    const [h] = skriptHashes('<head><script>var a = 1</script><script type="module" src="/x.js"></script></head>')
    expect(h).toBe(`'sha256-${createHash('sha256').update('var a = 1').digest('base64')}'`)
    const csp: string = cspFuer({}, [h])
    expect(csp).toContain(`script-src 'self' ${h} https://apis.google.com;`)
    expect(csp).toContain("object-src 'none'")
    expect(csp).not.toContain('unsafe-eval')
  })
  it('erlaubt für die Anmeldung mit Google nur gapi und den Rahmen der authDomain', () => {
    const csp: string = cspFuer({ VITE_FIREBASE_AUTH_DOMAIN: 'semmelpost.firebaseapp.com' }, [])
    expect(csp).toContain("script-src 'self' https://apis.google.com;")
    expect(csp).toContain('frame-src https://semmelpost.firebaseapp.com;')
    expect(cspFuer({}, [])).toContain('frame-src https://demo-semmelpost.firebaseapp.com;')
  })
  it('reCAPTCHA nur mit Schlüssel, Emulator nur im Emulator-Build', () => {
    expect(cspFuer({}, [])).not.toContain('recaptcha')
    expect(cspFuer({ VITE_RECAPTCHA_ENTERPRISE_KEY: 'k' }, [])).toContain('https://www.google.com/recaptcha/')
    expect(cspFuer({}, [])).not.toContain('127.0.0.1')
    expect(cspFuer({ VITE_USE_EMULATOR: 'true' }, [])).toContain('http://127.0.0.1:*')
  })
})
