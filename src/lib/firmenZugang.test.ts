import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { gemerkterZugang, merkeZugang, vergissZugang } from './firmenZugang'

const speicher = new Map<string, string>()
beforeEach(() => {
  speicher.clear()
  vi.stubGlobal('window', { localStorage: {
    getItem: (k: string) => speicher.get(k) ?? null, setItem: (k: string, v: string) => { speicher.set(k, v) }, removeItem: (k: string) => { speicher.delete(k) },
  } })
})
afterEach(() => { vi.unstubAllGlobals() })

it('merkt sich je Bäckerei einen Zugang und vergisst ihn wieder', () => {
  merkeZugang('kornblume', { id: 'f1', schluessel: 'k1' })
  expect(gemerkterZugang('kornblume')).toEqual({ id: 'f1', schluessel: 'k1' })
  expect(gemerkterZugang('nachbar')).toBeNull()
  vergissZugang('kornblume')
  expect(gemerkterZugang('kornblume')).toBeNull()
})
it('Kaputtes im Speicher zählt als nichts', () => {
  speicher.set('semmelpost:firma:kornblume', '{"id":1}')
  expect(gemerkterZugang('kornblume')).toBeNull()
  speicher.set('semmelpost:firma:kornblume', 'kein json')
  expect(gemerkterZugang('kornblume')).toBeNull()
})
