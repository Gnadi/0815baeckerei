import { describe, expect, it } from 'vitest'
import { LEERER_KONTAKT } from './neueBaeckerei'
import { gemeindeText, impressumZeilen, mailtoLink, mailVorlage } from './mailvorlage'

const kontakt = { ...LEERER_KONTAKT, firma: 'Backstube Kornblume e.U.', strasse: 'Kornblumengasse 1', plz: '4020', ort: 'Linz', telefon: '+43 732 000 000', email: 'hallo@kornblume.test', uid: 'ATU00000000' }

describe('impressumZeilen', () => {
  it('nennt Firma, Anschrift, Erreichbarkeit und UID', () => {
    expect(impressumZeilen(kontakt, 'Kornblume')).toEqual([
      'Backstube Kornblume e.U.', 'Kornblumengasse 1, 4020 Linz', 'Tel. +43 732 000 000 · hallo@kornblume.test', 'UID ATU00000000',
    ])
  })
  it('fällt ohne Angaben auf den Namen zurück', () => {
    expect(impressumZeilen(null, 'Kornblume')).toEqual(['Kornblume'])
    expect(impressumZeilen(LEERER_KONTAKT, 'Kornblume')).toEqual(['Kornblume'])
  })
})

describe('mailVorlage', () => {
  const teile = {
    werbung: 'Werbung: ', anrede: 'Liebe Kundschaft,', titel: 'Neu bei uns: Krapfen', text: 'Frisch gebacken.',
    bestellen: 'Hier bestellen: https://k.semmelpost.at/?q=mail', gruss: 'Herzliche Grüße', unterschrift: 'eure Familie Huber',
    abmelden: 'Keine Post mehr? Kurz antworten.', impressum: ['Backstube Kornblume e.U.', 'Linz'],
  }
  it('kennzeichnet den Betreff als Werbung und hängt Abmeldung und Impressum an', () => {
    const m = mailVorlage(teile)
    expect(m.betreff).toBe('Werbung: Neu bei uns: Krapfen')
    expect(m.text.split('\n\n')).toEqual([
      'Liebe Kundschaft,', 'Frisch gebacken.', 'Hier bestellen: https://k.semmelpost.at/?q=mail',
      'Herzliche Grüße\neure Familie Huber', 'Keine Post mehr? Kurz antworten.', 'Backstube Kornblume e.U.\nLinz',
    ])
  })
  it('lässt Leeres weg, statt Lücken zu lassen', () => {
    expect(mailVorlage({ ...teile, gruss: '', unterschrift: '', impressum: [] }).text).not.toContain('\n\n\n')
  })
})

describe('gemeindeText und mailtoLink', () => {
  it('setzt Text, Link und Impressum zusammen', () => {
    expect(gemeindeText({ zeilen: 'Frisches Gebäck.', link: 'https://k.at/?q=gemeinde', impressum: ['A', 'B'] })).toBe('Frisches Gebäck.\n\nhttps://k.at/?q=gemeinde\n\nA · B')
  })
  it('maskiert für mailto', () => {
    expect(mailtoLink('Werbung: A&B', 'Zeile 1\nZeile 2')).toBe('mailto:?subject=Werbung%3A%20A%26B&body=Zeile%201%0AZeile%202')
  })
})
