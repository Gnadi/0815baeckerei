import { describe, expect, it } from 'vitest'
import { pruefeBestellung } from '../services/pruefeBestellung'
import { bereinigeTouren, ladeliste, MAX_TOUREN, offeneStrassen, setzeStrasse, strassenSchluessel, teileAuf, verschiebeStrasse, type Tour } from './touren'

const b = (id: string, strasse: string, hausnummer: string, mehr: Record<string, unknown> = {}) => pruefeBestellung(id, {
  nummer: id, status: 'neu', zeit: '7:00', kunde: { name: 'Anna' }, adresse: { strasse, hausnummer, plz: '4020' },
  positionen: [{ id: 's', name: 'Semmel', preis: 0.6, menge: 4 }], gesamt: 4.4, zahlung: 'bar', ...mehr,
})
const TOUREN: Tour[] = [
  { id: 'nord', name: 'Nord', strassen: ['4020 Lindenweg', '4020 Am Hang'] },
  { id: 'sued', name: 'Süd', strassen: ['4020 Hauptstraße'] },
]

describe('teileAuf', () => {
  it('folgt der Reihenfolge der Straßen, nicht dem Alphabet', () => {
    const teile = teileAuf([b('1', 'Am Hang', '2'), b('2', 'Lindenweg', '10'), b('3', 'Lindenweg', '9')], TOUREN)
    expect(teile).toHaveLength(1)
    expect(teile[0].halte.map((x) => x.id)).toEqual(['3', '2', '1'])
  })
  it('das Lieferfenster geht vor – auch 6:30 vor 10:00', () => {
    const teile = teileAuf([b('spaet', 'Lindenweg', '1', { zeit: '10:00' }), b('frueh', 'Am Hang', '1', { zeit: '6:30' })], TOUREN)
    expect(teile[0].halte.map((x) => x.id)).toEqual(['frueh', 'spaet'])
  })
  it('was in keiner Tour steht, geht nicht verloren', () => {
    const teile = teileAuf([b('1', 'Hauptstr.', '1'), b('2', 'Mühlgasse', '1'), b('3', 'Hauptstraße', '1', { adresse: { strasse: 'Hauptstraße', hausnummer: '1', plz: '4600' } })], TOUREN)
    expect(teile.map((t) => [t.tour?.id ?? null, t.halte.map((x) => x.id)])).toEqual([['sued', ['1']], [null, ['3', '2']]])
  })
  it('mit Lagen zählt der Weg statt der Straßenliste – je Lieferfenster, weiter vom letzten Halt', () => {
    const halte = [b('weit', 'Lindenweg', '1'), b('nah', 'Am Hang', '1'), b('frueh', 'Am Hang', '9', { zeit: '6:30' }), b('fremd', 'Lindenweg', '2')]
    const lagen = { start: [0, 0] as const, halte: new Map([['weit', [900, 0]], ['nah', [500, 0]], ['frueh', [1000, 0]]] as [string, [number, number]][]) }
    // Um 6:30 geht es bis 1000 m hinaus; danach liegt „weit“ näher als „nah“. Ohne Lage kommt ein Halt zuletzt.
    expect(teileAuf(halte, TOUREN, lagen)[0].halte.map((x) => x.id)).toEqual(['frueh', 'weit', 'nah', 'fremd'])
    expect(teileAuf(halte, TOUREN, { ...lagen, start: null })[0].halte).toHaveLength(4)
  })
  it('ohne Touren bleibt alles eine Runde', () => {
    expect(teileAuf([b('1', 'Mühlgasse', '1'), b('2', 'Am Hang', '1')], []).map((t) => t.halte.map((x) => x.id))).toEqual([['2', '1']])
    expect(teileAuf([], TOUREN)).toEqual([])
  })
})

describe('Straßen ordnen', () => {
  it('Schreibweisen derselben Straße sind gleich', () => {
    const k = strassenSchluessel('4020 Hauptstraße')
    for (const s of ['4020 Hauptstr.', '4020 hauptstrasse', ' 4020  HAUPTSTRASSE ']) expect(strassenSchluessel(s)).toBe(k)
  })
  it('nennt die Straßen, die noch fehlen, einmal', () => {
    expect(offeneStrassen([b('1', 'Mühlgasse', '1'), b('2', 'mühlgasse', '2'), b('3', 'Lindenweg', '1')], TOUREN)).toEqual([{ strasse: '4020 Mühlgasse', halte: 2 }])
  })
  it('verlegt eine Straße in eine andere Tour und heraus', () => {
    expect(setzeStrasse(TOUREN, '4020 Lindenweg', 'sued').map((t) => t.strassen)).toEqual([['4020 Am Hang'], ['4020 Hauptstraße', '4020 Lindenweg']])
    expect(setzeStrasse(TOUREN, '4020 Lindenweg', null).map((t) => t.strassen)).toEqual([['4020 Am Hang'], ['4020 Hauptstraße']])
  })
  it('verschiebt, aber nicht über das Ende hinaus', () => {
    expect(verschiebeStrasse(TOUREN, 'nord', 0, 1)[0].strassen).toEqual(['4020 Am Hang', '4020 Lindenweg'])
    expect(verschiebeStrasse(TOUREN, 'nord', 0, -1)).toEqual(TOUREN)
    expect(verschiebeStrasse(TOUREN, 'nord', 1, 1)).toEqual(TOUREN)
  })
})

describe('bereinigeTouren', () => {
  it('macht aus Kaputtem etwas Gültiges', () => {
    for (const roh of [null, undefined, 'x', {}, [null, 3, {}, { id: 'A B' }, { id: 'ohne' }]]) expect(bereinigeTouren(roh)).toEqual([])
    expect(bereinigeTouren([{ id: 'a', name: 7, strassen: ['4020 Gasse', 4, ''] }])).toEqual([{ id: 'a', name: '', strassen: ['4020 Gasse'] }])
  })
  it('jede Straße und jede ID nur einmal, höchstens MAX_TOUREN', () => {
    expect(bereinigeTouren([{ id: 'a', strassen: ['1 Hauptstr.'] }, { id: 'b', strassen: ['1 Hauptstraße'] }, { id: 'a', strassen: [] }]).map((t) => t.strassen)).toEqual([['1 Hauptstr.'], []])
    expect(bereinigeTouren(Array.from({ length: 20 }, (_, i) => ({ id: `t${i}` })))).toHaveLength(MAX_TOUREN)
  })
})

describe('ladeliste', () => {
  it('zählt Sackerl, Gebäck und was zu kassieren ist, ohne Stornierte', () => {
    expect(ladeliste([b('1', 'A', '1'), b('2', 'A', '2', { zahlung: 'karte', status: 'geliefert', gesamt: 10.1 }), b('3', 'A', '3', { status: 'storniert' })]))
      .toEqual({ sackerl: 2, geliefert: 1, gebaeck: [{ id: 's', name: 'Semmel', menge: 8 }], bar: 4.4, karte: 10.1 })
  })
  it('fährt Firmen mit, kassiert an ihrer Tür aber nichts', () => {
    const l = ladeliste([b('1', 'A', '1'), b('f', 'A', '2', { zahlung: 'rechnung', firmaId: 'hotel', gesamt: 79.2 })])
    expect(l).toMatchObject({ sackerl: 2, gebaeck: [{ id: 's', menge: 8 }], bar: 4.4, karte: 0 })
  })
})
