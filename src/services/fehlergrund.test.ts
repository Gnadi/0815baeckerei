import { describe, expect, it } from 'vitest'
import { grundAusNachricht } from './fehlergrund'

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
