import { describe, expect, it } from 'vitest'
import { baeckereiMail, bestaetigungsMail, type MailBestellung } from '../../functions/src/mail'

// Was Kundschaft oder Bäckerei eintippen, landet im HTML der E-Mails: Name, Hinweis, Adresse, Produktnamen,
// Name der Bäckerei. Logo und Farbe stehen in Attributen. Nichts davon darf Markup werden.

const BOESE = `<img src=x onerror="alert(1)">'"`

const bestellung: MailBestellung = {
  nummer: 'K-0001', baeckereiName: `Kornblume ${BOESE}`, sprache: 'de', liefertag: new Date(2026, 11, 19), zeit: '7:00',
  kunde: { name: `Anna ${BOESE}`, email: 'anna@beispiel.at' },
  adresse: { strasse: `Hauptstraße ${BOESE}`, hausnummer: '5', stock: '', plz: '4020' },
  hinweis: `Hund ${BOESE}`,
  positionen: [{ name: `Semmel ${BOESE}`, preis: 0.6, menge: 2 }],
  zwischensumme: 1.2, lieferung: 0, gesamt: 1.2, zahlung: 'bar', ausserhalbGebiet: false,
  kontakt: { telefon: '+43 1', email: 'backstube@kornblume.test' },
  marke: { logoUrl: 'javascript:alert(1)', farbe: 'red;background:url(https://boese.test/x)' },
}

/** Das HTML ohne die erwarteten, maskierten Stellen: Darin darf kein Zeichen der Eingabe roh stehen. */
function pruefeMaskiert(html: string) {
  expect(html).not.toContain('<img src=x')
  expect(html).not.toContain('onerror="')
  expect(html).toContain('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;')
}

describe('E-Mail-HTML', () => {
  it('maskiert alle Eingaben in der Bestätigung an die Kundschaft', () => {
    const mail = bestaetigungsMail(bestellung, 'https://kornblume.semmelpost.test/bestellung/x?k=y', 'Freitag, 18:00')
    pruefeMaskiert(mail.message.html)
    // Name, Hinweis, Adresse, Produkt und Bäckerei kommen jeweils maskiert an.
    expect(mail.message.html.match(/&lt;img src=x/g)?.length).toBeGreaterThanOrEqual(5)
  })
  it('lässt nur http(s)-Logos und Hex-Farben in Attribute', () => {
    const html = bestaetigungsMail(bestellung, 'https://kornblume.semmelpost.test/b', 'x').message.html
    expect(html).not.toContain('javascript:')
    expect(html).not.toContain('boese.test')
    const gut = bestaetigungsMail({ ...bestellung, marke: { logoUrl: 'https://cdn.test/logo.webp?a=1&b="2"', farbe: '#2f6b4f' } }, 'https://k.test/b', 'x').message.html
    expect(gut).toContain('src="https://cdn.test/logo.webp?a=1&amp;b=&quot;2&quot;"')
    expect(gut).toContain('color:#2f6b4f')
  })
  it('maskiert auch die Nachricht an die Bäckerei', () => {
    const mail = baeckereiMail('backstube@kornblume.test', 'de', 'neu', bestellung, 'https://kornblume.semmelpost.test/verwaltung')
    pruefeMaskiert(mail.message.html)
  })
})
