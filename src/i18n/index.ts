import i18next, { type i18n } from 'i18next'
import { initReactI18next } from 'react-i18next'
import deCommon from '../locales/de/common.json'
import deLanding from '../locales/de/landing.json'
import deShop from '../locales/de/shop.json'
import enCommon from '../locales/en/common.json'
import enLanding from '../locales/en/landing.json'
import enShop from '../locales/en/shop.json'

// Was Kund:innen und die Startseite brauchen, ist gleich dabei: kein Nachladen, kein Flackern,
// und die vorgerenderte Startseite braucht es sofort. Konto und Verwaltung (gut die Hälfte
// aller Texte) kommen erst mit ihren Seiten (mitTexten), Kund:innen laden sie nie.
export const RESSOURCEN = {
  de: { common: deCommon, landing: deLanding, shop: deShop },
  en: { common: enCommon, landing: enLanding, shop: enShop },
}

const NACHGELADEN = {
  konto: () => Promise.all([import('../locales/de/konto.json'), import('../locales/en/konto.json')]),
  verwaltung: () => Promise.all([import('../locales/de/verwaltung.json'), import('../locales/en/verwaltung.json')]),
  recht: () => Promise.all([import('../locales/de/recht.json'), import('../locales/en/recht.json')]),
}
export type NachgeladenerBereich = keyof typeof NACHGELADEN

let instanz: i18n | null = null

/**
 * Lädt eine Seite zusammen mit ihren Texten, für React.lazy:
 * `lazy(() => mitTexten(['konto'], () => import('../konto/Registrieren')))`.
 * Erst wenn beides da ist, wird die Seite gezeigt – also nie mit fehlenden Texten.
 */
export async function mitTexten<T>(bereiche: NachgeladenerBereich[], seite: () => Promise<T>): Promise<T> {
  const [modul] = await Promise.all([seite(), ...bereiche.map(async (ns) => {
    const [de, en] = await NACHGELADEN[ns]()
    instanz?.addResourceBundle('de', ns, de.default, true, true)
    instanz?.addResourceBundle('en', ns, en.default, true, true)
  })])
  return modul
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
    ns: ['common', 'landing', 'shop'],
    defaultNS: 'common',
    interpolation: { escapeValue: false },
    initAsync: false,
  })
  instanz = inst
  return inst
}

/**
 * Suchmaschinen rendern die Seite mit englischem Browser (Googlebot meldet en-US). Ohne diese
 * Ausnahme stünde die Startseite auf Englisch im Index, obwohl unter derselben Adresse für
 * österreichische Leser:innen Deutsch kommt und die vorgerenderte Fassung Deutsch ist.
 */
export const istCrawler = (userAgent: string) => /bot\b|bot\/|crawler|spider|slurp|facebookexternalhit|embedly/i.test(userAgent)

/** ?lang=en, dann die zuletzt gewählte Sprache, dann die des Browsers. Nur im Browser aufrufen. */
export function browserSprache(): Sprache {
  const ausUrl = new URLSearchParams(window.location.search).get('lang')
  if (istSprache(ausUrl)) return ausUrl
  if (istCrawler(navigator.userAgent)) return 'de'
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
