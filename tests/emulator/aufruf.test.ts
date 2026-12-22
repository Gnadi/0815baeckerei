import { describe, expect, it } from 'vitest'
import { AKTION_CODES, ANLEGEN_CODES, anruferAus, BESTELL_CODES, BILD_CODES, codeFuer, ipVon, TEAM_CODES } from '../../functions/src/aufruf'
import de from '../../src/locales/de/shop.json'
import deKonto from '../../src/locales/de/konto.json'
import deVerwaltung from '../../src/locales/de/verwaltung.json'

// Der Kleber zwischen Callables und Modulen (functions/src/aufruf.ts). Braucht keinen Emulator, liegt aber hier,
// weil nur diese Tests Code aus functions/ laden.

describe('ipVon', () => {
  it('zählt nur den letzten Eintrag von X-Forwarded-For, den der Load-Balancer anhängt', () => {
    const echt = ipVon({ headers: { 'x-forwarded-for': '203.0.113.7' } })
    // Wer selbst Einträge voranstellt, kommt trotzdem in denselben Topf.
    expect(ipVon({ headers: { 'x-forwarded-for': '1.2.3.4, 5.6.7.8, 203.0.113.7' } })).toBe(echt)
    expect(ipVon({ headers: { 'x-forwarded-for': '9.9.9.9,203.0.113.7' } })).toBe(echt)
    expect(ipVon({ headers: { 'x-forwarded-for': '203.0.113.8' } })).not.toBe(ipVon({ headers: { 'x-forwarded-for': '198.51.100.8' } }))
  })
  it('fällt auf req.ip zurück, ohne Angabe auf einen gemeinsamen Topf', () => {
    expect(ipVon({ ip: '203.0.113.7', headers: {} })).toBe(ipVon({ headers: { 'x-forwarded-for': '203.0.113.7' } }))
    expect(ipVon({ headers: { 'x-forwarded-for': ' , ' } })).toBe(ipVon({ headers: {} }))
  })
})

describe('anruferAus', () => {
  it('liest uid, E-Mail und Bestätigung nur aus dem Token', () => {
    expect(anruferAus(undefined)).toBeNull()
    expect(anruferAus({ uid: 'u1', token: { email: 'a@b.test', email_verified: true } })).toEqual({ uid: 'u1', email: 'a@b.test', bestaetigt: true })
    // Nur ein echtes true gilt als bestätigt.
    expect(anruferAus({ uid: 'u1', token: { email_verified: 'true' } })).toEqual({ uid: 'u1', email: '', bestaetigt: false })
  })
})

describe('Fehlercodes', () => {
  it('ordnet Gründe dem Code zu, nach dem das SDK entscheidet', () => {
    expect(codeFuer(BESTELL_CODES, 'voll')).toBe('resource-exhausted')
    expect(codeFuer(BESTELL_CODES, 'zu-spaet')).toBe('failed-precondition')
    expect(codeFuer(BESTELL_CODES, 'baeckerei-fehlt')).toBe('not-found')
    expect(codeFuer(TEAM_CODES, 'nicht-erlaubt')).toBe('permission-denied')
    expect(codeFuer(TEAM_CODES, 'noch-offen')).toBe('failed-precondition')
    expect(codeFuer(BESTELL_CODES, 'gibt-es-nicht')).toBe('invalid-argument')
    expect(BILD_CODES.voll).toBe('resource-exhausted')
    expect(codeFuer(AKTION_CODES, 'nicht-gefunden', 'failed-precondition')).toBe('not-found')
    expect(codeFuer(AKTION_CODES, 'zu-spaet', 'failed-precondition')).toBe('failed-precondition')
    expect(codeFuer(ANLEGEN_CODES, 'schon-eine-baeckerei')).toBe('already-exists')
    expect(codeFuer(ANLEGEN_CODES, 'name-ungueltig')).toBe('invalid-argument')
  })
  it('jeder Grund, den der Zettel erklärt, hat einen eigenen Code', () => {
    // Fehlt eine Zuordnung, kommt der Grund trotzdem an – aber als invalid-argument, und ein Netzfehler
    // ließe sich nicht mehr von einem echten Grund unterscheiden.
    // Ohne Tabelle: Netzfehler und „unbekannt“, app-check (eigener Wurf in index.ts) und nicht-bereit (nur im Browser).
    const ohne = new Set(['unbekannt', 'app-check', 'nicht-bereit'])
    const erklaert = Object.keys(de.abgelehnt).filter((g) => !g.startsWith('functions/') && !ohne.has(g))
    for (const g of erklaert) expect(BESTELL_CODES, g).toHaveProperty(g)
  })
  it('jeder Grund des Teams hat einen Text, sonst sähe man nur „hat nicht geklappt“', () => {
    const texte = { ...deKonto.fehler, ...deVerwaltung.team.fehler }
    for (const g of Object.keys(TEAM_CODES)) expect(texte, g).toHaveProperty(g)
  })
})
