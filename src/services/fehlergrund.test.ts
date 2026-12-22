import { describe, expect, it } from 'vitest'
import { fehlerCode, grundAusNachricht } from './fehlergrund'

describe('grundAusNachricht', () => {
  it('entfernt den angehängten HTTP-Status', () => {
    expect(grundAusNachricht('zu-viele-bestellungen [429]')).toBe('zu-viele-bestellungen')
    expect(grundAusNachricht('voll')).toBe('voll')
  })
  it('fällt auf „unbekannt“ zurück', () => {
    expect(grundAusNachricht(undefined)).toBe('unbekannt')
    expect(grundAusNachricht('')).toBe('unbekannt')
  })
})

describe('fehlerCode', () => {
  it('nimmt bei Functions den Grund aus der Nachricht, Netzfehler bleiben ihr Code', () => {
    expect(fehlerCode({ code: 'functions/resource-exhausted', message: 'voll [429]' })).toBe('voll')
    expect(fehlerCode({ code: 'functions/unavailable', message: 'Failed to fetch' })).toBe('functions/unavailable')
    expect(fehlerCode({ code: 'functions/internal', message: 'internal' })).toBe('functions/internal')
  })
  it('Auth und Firestore haben nur ihren Code', () => {
    expect(fehlerCode({ code: 'auth/wrong-password', message: 'Firebase: …' })).toBe('auth/wrong-password')
    expect(fehlerCode(new Error('x'))).toBe('unbekannt')
    expect(fehlerCode(null)).toBe('unbekannt')
  })
})
