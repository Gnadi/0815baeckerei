import { afterEach, describe, expect, it, vi } from 'vitest'
import { bericht } from '../api/fehler'

describe('Fehlerberichte aus dem Browser', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('loggt gekürzt und ohne Query (dort stünde der Schlüssel eines Links)', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const r = await bericht(new Request('https://x.test/api/fehler', {
      method: 'POST', body: JSON.stringify({ meldung: 'x'.repeat(500), stelle: 'at Zettel', pfad: '/bestellung/abc?k=geheim' }),
    }))
    expect(r.status).toBe(204)
    const eintrag = JSON.parse(log.mock.calls[0][0] as string)
    expect(eintrag).toMatchObject({ severity: 'ERROR', pfad: '/bestellung/abc', stelle: 'at Zettel' })
    expect(eintrag.meldung).toHaveLength(300)
  })

  it('lehnt Unsinn und Riesen ab', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await bericht(new Request('https://x.test', { method: 'POST', body: 'kein json' }))).status).toBe(400)
    expect((await bericht(new Request('https://x.test', { method: 'POST', body: 'x'.repeat(9000) }))).status).toBe(413)
  })
})
