import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { LOGO_MAX_BYTES } from '../src/shared/bilder'

it('storage.rules nimmt Logos bis zur selben Grenze wie der Browser', () => {
  // Der Browser lehnt ab ≥ LOGO_MAX_BYTES ab (services/auftritt.ts), die Regeln erlauben nur darunter.
  const regeln = readFileSync('storage.rules', 'utf8')
  const treffer = /request\.resource\.size < (\d+) \* (\d+)/.exec(regeln)
  expect(treffer).not.toBeNull()
  expect(Number(treffer![1]) * Number(treffer![2])).toBe(LOGO_MAX_BYTES)
})
