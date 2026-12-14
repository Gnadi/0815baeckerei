import { describe, expect, it } from 'vitest'
import { beitrag, hashtags, ortTag, type BeitragsTeile } from './beitraege'

const teile: BeitragsTeile = {
  titel: 'Jeden Samstag frische Semmeln', text: 'Einmal bestellen, jede Woche geliefert.', link: 'https://k.semmelpost.at/?q=whatsapp',
  bioZeile: 'Bestellen: Link in der Bio.', bestellZeile: 'Hier bestellen: https://k.semmelpost.at/?q=facebook', hashtags: '#Linz #Bäckerei',
}

describe('ortTag', () => {
  it('macht aus dem Ort einen Hashtag', () => {
    expect(ortTag('Linz-Urfahr')).toBe('#LinzUrfahr')
    expect(ortTag('St. Pölten')).toBe('#StPölten')
    expect(ortTag(' – ')).toBe('')
  })
})

describe('hashtags', () => {
  it('stellt den Ort voran, lässt Doppelte und Unsinn weg und begrenzt', () => {
    expect(hashtags('#Bäckerei #bäckerei Frühstück #Linz', 'Linz')).toBe('#Linz #Bäckerei')
    expect(hashtags('#a1 #b2 #c3 #d4 #e5 #f6 #g7', 'Wels')).toBe('#Wels #a1 #b2 #c3 #d4 #e5')
  })
})

describe('beitrag', () => {
  it('Instagram verweist auf die Bio statt auf einen Link', () => {
    const t = beitrag('instagram', teile)
    expect(t).toContain('Link in der Bio')
    expect(t).not.toContain('https://')
    expect(t.endsWith('#Linz #Bäckerei')).toBe(true)
  })
  it('Facebook nennt den Link', () => expect(beitrag('facebook', teile)).toContain('?q=facebook'))
  it('WhatsApp setzt die Überschrift fett und streicht Sternchen darin', () => {
    expect(beitrag('whatsapp', { ...teile, titel: 'Neu: *Mohn*' }).split('\n')[0]).toBe('*Neu: Mohn*')
    expect(beitrag('whatsapp', teile)).toContain('?q=whatsapp')
  })
  it('Google lässt den Link aus dem Text', () => expect(beitrag('google', teile)).not.toContain('http'))
})
