import { describe, expect, it } from 'vitest'
import de from '../locales/de/verwaltung.json'
import en from '../locales/en/verwaltung.json'
import { DEMO_BAECKEREI } from '../demo/demoDaten'
import { BEITRAEGE, beitrag, formenAus, LAYOUT, liefertageDerWoche, type BeitragsKontext, type Uebersetze } from './beitraege'

// Übersetzt wie i18next, nur ohne Bibliothek: Schlüssel nachschlagen, {{werte}} einsetzen.
const uebersetzer = (texte: unknown): Uebersetze => (schluessel, werte = {}) => {
  const text = schluessel.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], texte)
  if (typeof text !== 'string') throw new Error(`Text fehlt: ${schluessel}`)
  return text.replace(/\{\{(\w+)\}\}/g, (_, n: string) => String(werte[n] ?? `{{${n}}}`))
}

const jetzt = new Date(2026, 10, 18, 10) // Mittwoch
const seite = {
  ...DEMO_BAECKEREI,
  einstellungen: { ...DEMO_BAECKEREI.einstellungen, geschlossen: [{ von: '2026-12-24', bis: '2026-12-26' }] },
}
const kontext: BeitragsKontext = { seite, eingabe: {}, loc: 'de-AT', wann: 'Sa, So · 6:00–9:00', schluss: 'bis 18 Uhr am Vortag', jetzt }

describe('beitrag', () => {
  it('hat zu jedem Beitrag Texte in beiden Sprachen, ohne leere Platzhalter', () => {
    for (const texte of [de, en]) {
      for (const art of BEITRAEGE) {
        const b = beitrag(art, { ...kontext, loc: texte === de ? 'de-AT' : 'en-GB' }, uebersetzer(texte))
        for (const teil of [b.sticker, b.kicker, b.titel, ...b.fakten]) expect(teil).not.toContain('{{')
        expect(b.titel).not.toBe('')
        expect(b.layout).toBe(LAYOUT[art])
      }
    }
  })
  it('bleibt kurz genug für ein Bild: höchstens zwei Zeilen Fakten', () => {
    for (const art of BEITRAEGE) expect(beitrag(art, kontext, uebersetzer(de)).fakten.length).toBeLessThanOrEqual(2)
  })
  it('nennt beim neuen Gebäck den Namen und zeichnet dessen Form', () => {
    const p = seite.produkte[1]
    const b = beitrag('neu', { ...kontext, eingabe: { produkt: p.name } }, uebersetzer(de))
    expect(b.titel).toBe(p.name)
    expect(b.formen).toEqual([p.form])
  })
  it('erinnert mit dem konkreten Bestellschluss des nächsten Liefertags', () => {
    const b = beitrag('erinnerung', kontext, uebersetzer(de))
    expect(b.fakten[0]).toMatch(/^Bestellschluss: \w+, \d/)
  })
  it('nimmt nur einen Liefertag, den es wirklich gibt', () => {
    const tage = liefertageDerWoche(seite.einstellungen.liefertage)
    expect(beitrag('liefertag', { ...kontext, eingabe: { tag: tage[0] } }, uebersetzer(de)).titel).toContain(new Date(2026, 10, 1 + tage[0]).toLocaleDateString('de-AT', { weekday: 'long' }))
    const fremd = [0, 1, 2, 3, 4, 5, 6].find((t) => !(seite.einstellungen.liefertage as number[]).includes(t))
    if (fremd !== undefined) {
      const letzter = new Date(2026, 10, 1 + tage[tage.length - 1]).toLocaleDateString('de-AT', { weekday: 'long' })
      expect(beitrag('liefertag', { ...kontext, eingabe: { tag: fremd } }, uebersetzer(de)).titel).toContain(letzter)
    }
  })
  it('sperrt den Urlaub, solange keiner eingetragen ist', () => {
    expect(beitrag('urlaub', kontext, uebersetzer(de)).fehlt).toBeNull()
    const ohne = { ...seite, einstellungen: { ...seite.einstellungen, geschlossen: [] } }
    expect(beitrag('urlaub', { ...kontext, seite: ohne }, uebersetzer(de)).fehlt).toBe('urlaub')
  })
})

describe('formenAus', () => {
  it('nimmt jede Form nur einmal, und ohne Sortiment Klassiker', () => {
    expect(formenAus([{ form: 'semmel' }, { form: 'semmel' }, { form: 'laib' }])).toEqual(['semmel', 'laib'])
    expect(formenAus([])).toEqual(['semmel', 'brezel', 'laib'])
  })
})
