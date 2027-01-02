import { describe, expect, it } from 'vitest'
import deMail from '../locales/de/mail.json'
import enMail from '../locales/en/mail.json'
import deKonto from '../locales/de/konto.json'
import enKonto from '../locales/en/konto.json'
import deVerwaltung from '../locales/de/verwaltung.json'
import enVerwaltung from '../locales/en/verwaltung.json'
import deRecht from '../locales/de/recht.json'
import enRecht from '../locales/en/recht.json'
import deFirma from '../locales/de/firma.json'
import enFirma from '../locales/en/firma.json'
import { RESSOURCEN as SOFORT } from '.'

// Alle Bereiche, auch die nachgeladenen (mitTexten in src/i18n/index.ts).
const RESSOURCEN = {
  de: { ...SOFORT.de, konto: deKonto, verwaltung: deVerwaltung, recht: deRecht, firma: deFirma },
  en: { ...SOFORT.en, konto: enKonto, verwaltung: enVerwaltung, recht: enRecht, firma: enFirma },
}

// Jeder Text muss in jeder Sprache da sein. Pluralformen (_one/_other) zählen als ein Schlüssel.
function schluessel(o: unknown, pfad = ''): string[] {
  if (typeof o !== 'object' || o === null) return [pfad.replace(/_(one|other)$/, '')]
  return Object.entries(o).flatMap(([k, v]) => schluessel(v, pfad ? `${pfad}.${k}` : k))
}

describe('Übersetzungen', () => {
  for (const ns of Object.keys(RESSOURCEN.de) as (keyof typeof RESSOURCEN.de)[]) {
    it(`${ns}: Deutsch und Englisch haben dieselben Schlüssel`, () => {
      const de = [...new Set(schluessel(RESSOURCEN.de[ns]))].sort()
      const en = [...new Set(schluessel(RESSOURCEN.en[ns]))].sort()
      expect(en).toEqual(de)
    })
  }
})

// Die E-Mail-Texte gehören nicht ins Browser-Bundle (die Cloud Functions bündeln sie), werden
// aber genauso geprüft.
it('mail: Deutsch und Englisch haben dieselben Schlüssel', () => {
  expect([...new Set(schluessel(enMail))].sort()).toEqual([...new Set(schluessel(deMail))].sort())
})
