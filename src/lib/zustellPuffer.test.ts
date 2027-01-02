import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lesePuffer, merkeZustellung, mitPuffer, sendePuffer } from './zustellPuffer'

const netzFehler = Object.assign(new Error('weg'), { code: 'unknown' })

describe('Zustellpuffer', () => {
  beforeEach(() => {
    const speicher = new Map<string, string>()
    vi.stubGlobal('window', { localStorage: { getItem: (k: string) => speicher.get(k) ?? null, setItem: (k: string, v: string) => speicher.set(k, v), removeItem: (k: string) => speicher.delete(k) } })
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('behält bei einem Funkloch alles und sendet es später', async () => {
    merkeZustellung('b1', 'o1', 'geliefert')
    merkeZustellung('b1', 'o2', 'geliefert')
    expect(await sendePuffer('b1', () => Promise.reject(netzFehler))).toEqual({ offen: 2, abgelehnt: [] })
    const gesendet: string[] = []
    expect(await sendePuffer('b1', async (id, s) => { gesendet.push(`${id}:${s}`) })).toEqual({ offen: 0, abgelehnt: [] })
    expect(gesendet).toEqual(['o1:geliefert', 'o2:geliefert'])
    expect(lesePuffer('b1')).toEqual({})
  })
  it('verwirft, was der Server endgültig ablehnt, und macht weiter', async () => {
    merkeZustellung('b1', 'o1', 'geliefert')
    merkeZustellung('b1', 'o2', 'geliefert')
    const setze = vi.fn((id: string) => (id === 'o1' ? Promise.reject(Object.assign(new Error(), { code: 'permission-denied' })) : Promise.resolve()))
    expect(await sendePuffer('b1', setze)).toEqual({ offen: 0, abgelehnt: ['o1'] })
    expect(setze).toHaveBeenCalledTimes(2)
  })
  it('„Rückgängig“ während des Sendens geht nicht verloren', async () => {
    merkeZustellung('b1', 'o1', 'geliefert')
    const gesendet: string[] = []
    await sendePuffer('b1', async (_id, s) => {
      gesendet.push(s)
      if (s === 'geliefert') merkeZustellung('b1', 'o1', 'gepackt')
    })
    expect(gesendet).toEqual(['geliefert', 'gepackt'])
  })
  it('ist je Bäckerei getrennt und verträgt Kaputtes', () => {
    merkeZustellung('b1', 'o1', 'geliefert')
    expect(lesePuffer('b2')).toEqual({})
    window.localStorage.setItem('semmelpost:zustellung:b2', '{"o1":"storniert","o2":"geliefert"}')
    expect(lesePuffer('b2')).toEqual({ o2: 'geliefert' })
    window.localStorage.setItem('semmelpost:zustellung:b2', '{kaputt')
    expect(lesePuffer('b2')).toEqual({})
  })
  it('geht auch ohne localStorage', () => {
    vi.stubGlobal('window', { get localStorage() { throw new Error('gesperrt') } })
    merkeZustellung('b3', 'o1', 'geliefert')
    expect(lesePuffer('b3')).toEqual({ o1: 'geliefert' })
  })
  it('liegt über dem Stand vom Server, aber nicht über einem Storno', () => {
    expect(mitPuffer([{ id: 'a', status: 'neu' }, { id: 'b', status: 'storniert' }, { id: 'c', status: 'neu' }], { a: 'geliefert', b: 'geliefert' }).map((x) => x.status))
      .toEqual(['geliefert', 'storniert', 'neu'])
  })
})
