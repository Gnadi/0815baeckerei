import i18next, { type i18n } from 'i18next'
import { initReactI18next } from 'react-i18next'
import deCommon from '../locales/de/common.json'
import deKonto from '../locales/de/konto.json'
import deLanding from '../locales/de/landing.json'
import deShop from '../locales/de/shop.json'
import deVerwaltung from '../locales/de/verwaltung.json'
import enCommon from '../locales/en/common.json'
import enKonto from '../locales/en/konto.json'
import enLanding from '../locales/en/landing.json'
import enShop from '../locales/en/shop.json'
import enVerwaltung from '../locales/en/verwaltung.json'

// Die Texte sind klein genug, um sie mitzuliefern: kein Nachladen, kein Flackern,
// und die vorgerenderte Startseite braucht sie ohnehin sofort.
export const RESSOURCEN = {
  de: { common: deCommon, konto: deKonto, landing: deLanding, shop: deShop, verwaltung: deVerwaltung },
  en: { common: enCommon, konto: enKonto, landing: enLanding, shop: enShop, verwaltung: enVerwaltung },
}

export const SPRACHEN = ['de', 'en'] as const
export type Sprache = (typeof SPRACHEN)[number]

const SPEICHER = 'semmelpost:sprache'

const istSprache = (s: string | null | undefined): s is Sprache => !!s && (SPRACHEN as readonly string[]).includes(s)

export function erstelleI18n(sprache: Sprache = 'de'): i18n {
  const inst = i18next.createInstance()
  inst.use(initReactI18next).init({
    resources: RESSOURCEN,
    lng: sprache,
    fallbackLng: 'de',
    supportedLngs: [...SPRACHEN],
    ns: ['common', 'konto', 'landing', 'shop', 'verwaltung'],
    defaultNS: 'common',
    interpolation: { escapeValue: false },
    initAsync: false,
  })
  return inst
}

/** ?lang=en, dann die zuletzt gewählte Sprache, dann die des Browsers. Nur im Browser aufrufen. */
export function browserSprache(): Sprache {
  const ausUrl = new URLSearchParams(window.location.search).get('lang')
  if (istSprache(ausUrl)) return ausUrl
  try {
    const gemerkt = window.localStorage.getItem(SPEICHER)
    if (istSprache(gemerkt)) return gemerkt
  } catch { /* Speicher gesperrt: dann eben der Browser */ }
  for (const l of navigator.languages ?? [navigator.language]) {
    const kurz = l.slice(0, 2).toLowerCase()
    if (istSprache(kurz)) return kurz
  }
  return 'de'
}

export function merkeSprache(sprache: Sprache) {
  try { window.localStorage.setItem(SPEICHER, sprache) } catch { /* nur Komfort */ }
  document.documentElement.lang = sprache === 'de' ? 'de-AT' : 'en'
}
