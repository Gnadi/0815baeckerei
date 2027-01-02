import { describe, expect, it } from 'vitest'
import { findeAdresse, leseAdressblatt, registerName } from './adressregister'

const blatt = leseAdressblatt({
  stand: '01.10.2026', raster: 5,
  strassen: [
    ['Dr.-Karl-Renner-Straße', '1,100,100 3,4,0 3a,1,0 12,20,0'],
    ['Dorfstraße', '1,0,0 2,2,0'],
    ['Dorfstraße', '1,2000,0 7,2,0'],
  ],
})!

describe('Adressregister', () => {
  it('liest die Abstände zusammen', () => {
    expect(findeAdresse(blatt, 'Dr.-Karl-Renner-Straße', '12')).toEqual([625, 500])
    expect(blatt.stand).toBe('01.10.2026')
  })
  it('findet, was Kundschaft so schreibt', () => {
    for (const s of ['Dr Karl Renner Str.', 'dr. karl-renner-strasse', 'DR.KARL RENNER STRAßE']) expect(findeAdresse(blatt, s, '3')).toEqual([520, 500])
    expect(findeAdresse(blatt, 'Dr.-Karl-Renner-Straße', '3 A/2/7')).toEqual([525, 500])
    expect(findeAdresse(blatt, 'Dr.-Karl-Renner-Straße', '3/Top 4')).toEqual([520, 500])
    // Alles im Straßenfeld, wie es das automatische Ausfüllen macht.
    expect(findeAdresse(blatt, 'Dr.-Karl-Renner-Straße 12', '')).toEqual([625, 500])
    expect(registerName('St. Peter-Straße')).toBe(registerName('Sankt-Peter-Straße'))
    expect(registerName('Mühlgasse')).toBe(registerName('Muehlgasse'))
  })
  it('nimmt für unbekannte Nummern das nächste Haus, für unbekannte Straßen nichts', () => {
    expect(findeAdresse(blatt, 'Dr.-Karl-Renner-Straße', '11')).toEqual([625, 500])
    expect(findeAdresse(blatt, 'Dr.-Karl-Renner-Straße', '3b')).toEqual([520, 500])
    expect(findeAdresse(blatt, 'Erfundene Gasse', '1')).toBeNull()
  })
  it('gleichnamige Straßen: zuerst die mit der Nummer, dann die nähere', () => {
    expect(findeAdresse(blatt, 'Dorfstraße', '7', [0, 0])).toEqual([10010, 0])
    expect(findeAdresse(blatt, 'Dorfstraße', '1', [0, 0])).toEqual([0, 0])
    expect(findeAdresse(blatt, 'Dorfstraße', '1', [9000, 0])).toEqual([10000, 0])
  })
  it('macht aus Kaputtem nichts', () => {
    for (const roh of [null, 'x', {}, { stand: '1', raster: 5 }]) expect(leseAdressblatt(roh)).toBeNull()
    expect(leseAdressblatt({ stand: '1', raster: 5, strassen: [['A', 'kaputt'], null, ['B', '1,1,1']] })!.strassen.size).toBe(1)
  })
})
