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

// Je Bereich und Sprache eine eigene Datei: Geladen wird nur die gerade gewählte Sprache, die andere erst beim
// Umschalten (wechsleSprache). Die Texte der Verwaltung allein sind je Sprache knapp 40 KB.
const NACHGELADEN = {
  konto: { de: () => import('../locales/de/konto.json'), en: () => import('../locales/en/konto.json') },
  verwaltung: { de: () => import('../locales/de/verwaltung.json'), en: () => import('../locales/en/verwaltung.json') },
  // Das Bestellblatt für Geschäftskundschaft (/b2b): Haushalte laden es nie.
  firma: { de: () => import('../locales/de/firma.json'), en: () => import('../locales/en/firma.json') },
  recht: { de: () => import('../locales/de/recht.json'), en: () => import('../locales/en/recht.json') },
}
export type NachgeladenerBereich = keyof typeof NACHGELADEN

let instanz: i18n | null = null
/** Welche Bereiche eine Seite schon gebraucht hat – die kommen beim Umschalten der Sprache mit. */
const gebraucht = new Set<NachgeladenerBereich>()

async function ladeBereich(ns: NachgeladenerBereich, sprache: Sprache) {
  if (!instanz || instanz.hasResourceBundle(sprache, ns)) return
  const texte = await NACHGELADEN[ns][sprache]()
  instanz.addResourceBundle(sprache, ns, texte.default, true, true)
}

const aktiveSprache = (): Sprache => (istSprache(instanz?.resolvedLanguage) ? instanz.resolvedLanguage : 'de')

/**
 * Lädt eine Seite zusammen mit ihren Texten, für React.lazy:
 * `lazy(() => mitTexten(['konto'], () => import('../konto/Registrieren')))`.
 * Erst wenn beides da ist, wird die Seite gezeigt – also nie mit fehlenden Texten.
 */
export async function mitTexten<T>(bereiche: NachgeladenerBereich[], seite: () => Promise<T>): Promise<T> {
  bereiche.forEach((b) => gebraucht.add(b))
  const [modul] = await Promise.all([seite(), ...bereiche.map((ns) => ladeBereich(ns, aktiveSprache()))])
  return modul
}

/** Sprache umschalten, erst nachdem die Texte der schon offenen Bereiche in der neuen Sprache da sind. */
export async function wechsleSprache(sprache: Sprache) {
  await Promise.all([...gebraucht].map((ns) => ladeBereich(ns, sprache)))
  await instanz?.changeLanguage(sprache)
  merkeSprache(sprache)
}

export const SPRACHEN = ['de', 'en'] as const
export type Sprache = (typeof SPRACHEN)[number]

export const SPEICHER = 'semmelpost:sprache'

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
/** Steht auch im Inline-Skript von index.html (ein Test vergleicht beide). */
export const CRAWLER_MUSTER = /bot\b|bot\/|crawler|spider|slurp|facebookexternalhit|embedly/i
export const istCrawler = (userAgent: string) => CRAWLER_MUSTER.test(userAgent)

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
