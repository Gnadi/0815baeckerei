import { describe, expect, it } from 'vitest'
import { bereinigeKanaele, hatKanaele, kanalKurz, LEERE_KANAELE, pruefeKanalLink } from './kanaele'

describe('pruefeKanalLink', () => {
  it('nimmt Adressen des eigenen Anbieters', () => {
    expect(pruefeKanalLink('instagram', ' https://www.instagram.com/kornblume ')).toBe('https://www.instagram.com/kornblume')
    expect(pruefeKanalLink('facebook', 'https://facebook.com/backstube.kornblume')).not.toBeNull()
    expect(pruefeKanalLink('whatsapp', 'https://whatsapp.com/channel/0029VaAbC12345')).not.toBeNull()
    expect(pruefeKanalLink('google', 'https://g.page/r/CabcDEF123/review')).not.toBeNull()
    expect(pruefeKanalLink('google', 'https://search.google.com/local/writereview?placeid=ChIJabc123')).not.toBeNull()
    expect(pruefeKanalLink('google', 'https://maps.app.goo.gl/AbCd1234')).not.toBeNull()
    expect(pruefeKanalLink('instagram', '')).toBe('')
  })
  it('lehnt fremde Anbieter, Tricks und Umwege ab', () => {
    const falsch: [Parameters<typeof pruefeKanalLink>[0], unknown][] = [
      ['instagram', 'http://instagram.com/x'], ['instagram', 'javascript:alert(1)'], ['instagram', 'https://instagram.com.boese.example/x'],
      ['instagram', 'https://instagram.com@boese.example/x'], ['instagram', 'https://boese.example/instagram.com/x'],
      ['instagram', 'https://instagram.com/'], ['instagram', 'https://instagram.com/x y'], ['instagram', 'https://instagram.com/x#a'],
      ['instagram', 'https://facebook.com/x'], ['facebook', 'https://instagram.com/x'], ['whatsapp', 'https://wa.me/4367612345'],
      ['whatsapp', 'https://whatsapp.com/channel/ab'], ['google', 'https://www.google.com/url?q=https://boese.example'],
      ['google', 'https://google.com.boese.example/maps/x'], ['instagram', `https://instagram.com/${'a'.repeat(200)}`],
      ['instagram', 5], ['instagram', null], ['instagram', '<script>'],
    ]
    for (const [k, v] of falsch) expect(pruefeKanalLink(k, v), `${k} ${String(v)}`).toBeNull()
  })
})

describe('bereinigeKanaele', () => {
  it('behält Gültiges, leert Ungültiges und ignoriert Fremdes', () => {
    expect(bereinigeKanaele({ instagram: 'https://instagram.com/k', facebook: 'http://x', geheim: 'ja' }))
      .toEqual({ ...LEERE_KANAELE, instagram: 'https://instagram.com/k' })
    expect(bereinigeKanaele(null)).toEqual(LEERE_KANAELE)
  })
  it('kürzt für die Anzeige und erkennt „keine Kanäle“', () => {
    expect(kanalKurz('https://www.instagram.com/kornblume/')).toBe('instagram.com/kornblume')
    expect(hatKanaele(LEERE_KANAELE)).toBe(false)
    expect(hatKanaele({ ...LEERE_KANAELE, google: 'https://g.page/r/x' })).toBe(true)
    expect(hatKanaele(undefined)).toBe(false)
  })
})
