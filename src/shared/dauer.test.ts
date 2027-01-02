import { describe, expect, it } from 'vitest'
import { bereinigeDauer, hatPlan, planFuer, planZeilen, pruefeDauer } from './dauer'
import type { Wochentag } from './typen'

const ort = (id: string) => ({ id, name: id, strasse: 'Gasse', hausnummer: '1', stock: '', plz: '4020', zeit: '6:00', hinweis: '' })
const F = {
  orte: [ort('kueche'), ort('filiale')], liefertage: [1, 2, 3] as Wochentag[],
  preise: [{ produktId: 'semmel', preis: 0.5, hoechstens: 100 }, { produktId: 'brot', preis: 4, hoechstens: null }],
}

describe('Dauerbestellung', () => {
  it('nimmt Nullen, leere Tage und Tage ohne Lieferung heraus', () => {
    expect(pruefeDauer({ plan: { kueche: { 1: { semmel: 50, brot: 0 }, 2: { semmel: 0 }, 6: { semmel: 5 } }, filiale: {} } }, F)).toEqual({ ok: true, wert: { plan: { kueche: { 1: { semmel: 50 } } }, pause: null } })
  })
  it('behält, was schon im Plan stand, und weist neues Unbekanntes ab', () => {
    const plan = { kueche: { 1: { kipferl: 3 } } }
    expect(pruefeDauer({ plan }, F)).toEqual({ ok: false, grund: 'produkt-fehlt', produkte: ['kipferl'] })
    expect(pruefeDauer({ plan }, F, plan)).toMatchObject({ ok: true })
  })
  it('zählt die Höchstmenge je Tag über alle Orte', () => {
    const plan = (n: number) => ({ plan: { kueche: { 1: { semmel: 60 }, 2: { semmel: 100 } }, filiale: { 1: { semmel: n } } } })
    expect(pruefeDauer(plan(40), F)).toMatchObject({ ok: true })
    expect(pruefeDauer(plan(41), F)).toEqual({ ok: false, grund: 'zu-wenig', produkte: ['semmel'] })
  })
  it('prüft Pause, Wochentage und Mengen', () => {
    for (const pause of [{ von: '2027-02-31', bis: '2027-03-01' }, { von: '2027-03-02', bis: '2027-03-01' }, { von: '2027-03-02' }, 'x']) expect(pruefeDauer({ plan: {}, pause }, F)).toEqual({ ok: false, grund: 'pause-ungueltig' })
    for (const tage of [{ 7: { semmel: 1 } }, { x: { semmel: 1 } }, { 1: { semmel: -1 } }, { 1: { semmel: '5' } }, { 1: { semmel: 2001 } }]) expect(pruefeDauer({ plan: { kueche: tage } }, F)).toMatchObject({ ok: false, grund: 'eingabe-ungueltig' })
  })
  it('sagt, was an einem Tag kommt – in der Pause nichts', () => {
    const d = { plan: { kueche: { 1: { semmel: 5 } } }, pause: { von: '2027-01-11', bis: '2027-01-11' } }
    expect(planFuer(d, 'kueche', new Date(2027, 0, 4))).toEqual({ semmel: 5 })
    expect(planFuer(d, 'kueche', new Date(2027, 0, 11))).toEqual({})
    expect(planFuer(d, 'filiale', new Date(2027, 0, 4))).toEqual({})
  })
  it('fasst Tage mit gleichem Korb zusammen, Sonntag zuletzt', () => {
    expect(planZeilen({ 0: { semmel: 5 }, 1: { semmel: 5, brot: 1 }, 2: { brot: 1, semmel: 5 }, 3: { semmel: 5 } })).toEqual([{ tage: [1, 2], korb: { semmel: 5, brot: 1 } }, { tage: [3, 0], korb: { semmel: 5 } }])
  })
  it('übersteht kaputte Daten', () => {
    for (const roh of [undefined, null, 'x', [], { plan: 5, pause: 1, namen: null }, { plan: { kueche: { 1: { semmel: 'x' } } } }]) expect(hatPlan(bereinigeDauer(roh).plan)).toBe(false)
  })
})
