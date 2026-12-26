import { describe, expect, it } from 'vitest'
import html from '../../index.html?raw'
import { CRAWLER_MUSTER, istCrawler, SPEICHER } from '.'

describe('istCrawler', () => {
  it('erkennt Suchmaschinen und Link-Vorschauen', () => {
    for (const ua of [
      'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
      'DuckDuckBot/1.1; (+http://duckduckgo.com/duckduckbot.html)',
      'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
    ]) expect(istCrawler(ua), ua).toBe(true)
  })

  it('lässt normale Browser in Ruhe', () => {
    for (const ua of [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    ]) expect(istCrawler(ua), ua).toBe(false)
  })
})

describe('Spracherkennung im Inline-Skript von index.html', () => {
  it('nimmt dasselbe Crawler-Muster und denselben Speicher wie browserSprache', () => {
    expect(html).toContain(`/${CRAWLER_MUSTER.source}/i.test(navigator.userAgent)`)
    expect(html).toContain(`localStorage.getItem('${SPEICHER}')`)
  })
})
