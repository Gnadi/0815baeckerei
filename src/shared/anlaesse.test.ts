import { describe, expect, it } from 'vitest'
import { ANLAESSE, ANLAESSE_DRUCK, anlassWerte, EINGABE_FUER } from './anlaesse'
import type { BaeckereiSeite } from './typen'

const seite = {
  einstellungen: {
    liefertage: [6, 3, 0],
    liefergebiet: { plz: ['4020', '4030'], strassen: [] },
    geschlossen: [{ von: '2026-08-01', bis: '2026-08-14' }, { von: '2026-12-24', bis: '2026-12-26' }],
  },
  produkte: [{ name: 'Mohnsemmel' }, { name: 'Laugenbrezel' }],
  kanaele: { instagram: '', facebook: '', whatsapp: '', google: 'https://g.page/r/Cabc123/review' },
} as unknown as Pick<BaeckereiSeite, 'einstellungen' | 'produkte' | 'kanaele'>

const jetzt = new Date(2026, 10, 20, 10)

describe('anlassWerte', () => {
  it('kennt zu jedem Anlass, welche Angabe er braucht', () => {
    for (const a of ANLAESSE) expect(a in EINGABE_FUER).toBe(true)
  })
  it('schlägt das erste Gebäck vor und nimmt die Eingabe, wenn es eine gibt', () => {
    expect(anlassWerte('neu', seite, {}, 'de-AT', jetzt).werte.produkt).toBe('Mohnsemmel')
    expect(anlassWerte('neu', seite, { produkt: ' Krapfen ' }, 'de-AT', jetzt).werte.produkt).toBe('Krapfen')
    expect(anlassWerte('neu', { ...seite, produkte: [] }, {}, 'de-AT', jetzt)).toEqual({ werte: { produkt: '' }, fehlt: 'produkt' })
  })
  it('schlägt die zuletzt eingetragene Postleitzahl vor', () => {
    expect(anlassWerte('gebiet', seite, {}, 'de-AT', jetzt).werte.ort).toBe('4030')
    expect(anlassWerte('gebiet', seite, { ort: 'Leonding' }, 'de-AT', jetzt).werte.ort).toBe('Leonding')
  })
  it('nimmt für das Abo den letzten Liefertag der Woche', () => {
    expect(anlassWerte('abo', seite, {}, 'de-AT', jetzt).werte.wochentag).toBe('Sonntag')
  })
  it('findet den nächsten Betriebsurlaub, und überspringt vergangenen', () => {
    const r = anlassWerte('urlaub', seite, {}, 'de-AT', jetzt)
    expect(r.fehlt).toBeNull()
    expect(r.werte.von).toContain('24')
    expect(r.werte.bis).toContain('26')
  })
  it('nimmt für die Bewertung den Google-Link, und meldet, wenn er fehlt', () => {
    expect(anlassWerte('bewertung', seite, {}, 'de-AT', jetzt)).toEqual({ werte: { link: 'https://g.page/r/Cabc123/review' }, fehlt: null })
    const ohne = { ...seite, kanaele: { instagram: '', facebook: '', whatsapp: '', google: '' } }
    expect(anlassWerte('bewertung', ohne, {}, 'de-AT', jetzt)).toEqual({ werte: { link: '' }, fehlt: 'google' })
  })
  it('bietet die Bewertung nicht für Papier an', () => {
    expect(ANLAESSE_DRUCK).not.toContain('bewertung')
    expect(ANLAESSE_DRUCK).toContain('urlaub')
  })
  it('meldet, wenn kein Betriebsurlaub eingetragen ist', () => {
    const leer = { ...seite, einstellungen: { ...seite.einstellungen, geschlossen: [] } }
    expect(anlassWerte('urlaub', leer, {}, 'de-AT', jetzt)).toEqual({ werte: { von: '', bis: '' }, fehlt: 'urlaub' })
  })
})
