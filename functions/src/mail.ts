import type { Firestore, Transaction, WriteBatch } from 'firebase-admin/firestore'
import deTexte from '../../src/locales/de/mail.json'
import enTexte from '../../src/locales/en/mail.json'
import { datumKurz, datumLang, euro, locale, wochentag, wochentagKurz } from '../../src/shared/format'
import { planZeilen, type Dauer } from '../../src/shared/dauer'
import type { FirmenDaten } from '../../src/shared/firma'
import { tageKurz } from '../../src/shared/liefertage'
import type { Zahlweise } from '../../src/shared/typen'
import { ausSchluessel } from '../../src/shared/zeit'

// E-Mails gehen über `mail/`: Ein Dokument dort verschickt die Function `mailVersenden`
// (`versand.ts`, SMTP über Brevo). Absender und SMTP-Zugang stehen in ihrer Konfiguration, nicht
// im Dokument. Die Texte liegen bei den anderen Übersetzungen (src/locales/*/mail.json).

export const MAIL = 'mail'

type Texte = typeof deTexte
const TEXTE: Record<'de' | 'en', Texte> = { de: deTexte, en: enTexte }

const ersetze = (text: string, werte: Record<string, string>) => text.replace(/\{\{(\w+)\}\}/g, (_, k: string) => werte[k] ?? '')

const html = (s: string) => s.replace(/[&<>"']/g, (z) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[z]!)

export interface MailBestellung {
  nummer: string
  baeckereiName: string
  sprache: 'de' | 'en'
  liefertag: Date
  zeit: string
  kunde: { name: string; email: string }
  adresse: { strasse: string; hausnummer: string; stock: string; plz: string }
  hinweis: string
  positionen: { name: string; preis: number; menge: number }[]
  zwischensumme: number
  lieferung: number
  gesamt: number
  zahlung: Zahlweise
  ausserhalbGebiet: boolean
  kontakt?: MailKontakt | null
  marke?: MailMarke | null
}

/** Wie die Kundschaft die Bäckerei erreicht – aus ihrem Impressum. */
export interface MailKontakt {
  telefon: string
  email: string
}

export interface Mail {
  to: string
  /** Antworten gehen an die Bäckerei, nicht an den Absender von Semmelpost. */
  replyTo?: string
  message: { subject: string; text: string; html: string }
}

/**
 * Legt eine E-Mail zum Verschicken an – aber nur, wenn es eine Empfängerin gibt. Bestellungen,
 * die die Bäckerei für Kund:innen ohne E-Mail einträgt (Telefon), bekommen keine Post.
 */
export function verschicke(schreiber: Transaction | WriteBatch, db: Firestore, mail: Mail): void {
  if (!mail.to) return
  // `erstelltAm`: Auch eine E-Mail, die nie verarbeitet wurde (Trigger lief nicht), verschwindet nach der Frist.
  const dok = { ...mail, erstelltAm: new Date() }
  // Transaction und WriteBatch haben dieselbe set-Signatur, aber TypeScript vereint die Überladungen nicht.
  if ('commit' in schreiber) schreiber.set(db.collection(MAIL).doc(), dok)
  else schreiber.set(db.collection(MAIL).doc(), dok)
}

/** „Fragen? +43 … · hallo@…“ – nur, wenn die Bäckerei etwas eingetragen hat. */
function fragen(t: Texte, kontakt?: MailKontakt | null): string[] {
  const teile = [kontakt?.telefon, kontakt?.email].filter(Boolean)
  return teile.length ? [ersetze(t.fragen, { kontakt: teile.join(' · ') })] : []
}

const mitAntwort = (m: Mail, kontakt?: MailKontakt | null): Mail => (kontakt?.email ? { ...m, replyTo: kontakt.email } : m)

/** Logo und Akzentfarbe der Bäckerei, wie veröffentlicht (Spiegel). */
export interface MailMarke {
  logoUrl: string | null
  farbe: string | null
}

const FARBE = /^#[0-9a-fA-F]{6}$/

/**
 * Ein Absatz pro Zeile; im HTML wird alles Eingegebene maskiert. Mit Marke steht das Logo
 * oben und Links haben die Akzentfarbe – beide kommen aus der veröffentlichten Seite und
 * werden hier noch einmal geprüft, weil sie in HTML-Attributen landen.
 */
function zusammensetzen(to: string, betreff: string, zeilen: (string | { link: string })[], marke?: MailMarke | null): Mail {
  const farbe = marke?.farbe && FARBE.test(marke.farbe) ? marke.farbe : '#2d47a8'
  const logo = marke?.logoUrl && /^https?:\/\//.test(marke.logoUrl) ? `<p><img src="${html(marke.logoUrl)}" alt="" style="max-height:72px;max-width:200px"></p>` : ''
  const text = zeilen.map((z) => (typeof z === 'string' ? z : z.link)).join('\n\n')
  const inhalt = zeilen
    .map((z) => (typeof z === 'string' ? `<p>${html(z).replace(/\n/g, '<br>')}</p>` : `<p><a href="${html(z.link)}" style="color:${farbe}">${html(z.link)}</a></p>`))
    .join('')
  return { to, message: { subject: betreff, text, html: `<div style="font-family:Georgia,serif;font-size:16px;line-height:1.5;color:#24211d">${logo}${inhalt}</div>` } }
}

const adresseText = (a: MailBestellung['adresse']) => `${a.strasse} ${a.hausnummer}${a.stock ? `/${a.stock}` : ''}, ${a.plz}`

/**
 * Bestätigung einer neuen, geänderten oder aus einem Abo angelegten Bestellung. `abo` hängt
 * den Link zum Abo an (neues Abo oder aus dem Abo angelegt); `gekuerzt` sagt, dass das Abo
 * nicht alles bekommen hat.
 */
export function bestaetigungsMail(
  b: MailBestellung, link: string, schluss: string, art: 'neu' | 'geaendert' | 'abo' = 'neu',
  abo?: { link: string; gekuerzt?: boolean; unbestaetigt?: boolean },
  /** Öffnet den Zettel mit dieser Bestellung vorausgefüllt. Nicht bei Abos – die kommen ohnehin wieder. */
  wieder?: string,
): Mail {
  const t = TEXTE[b.sprache]
  const loc = locale(b.sprache)
  const tag = datumLang(b.liefertag, loc)
  const w = { baeckerei: b.baeckereiName, tag, zeit: b.zeit, name: b.kunde.name, nummer: b.nummer, schluss }
  const adresse = adresseText(b.adresse)
  const positionen = [
    ersetze(t.bestaetigung.positionen, w),
    ...b.positionen.map((p) => `${p.menge}× ${p.name} – ${euro(p.preis * p.menge, loc)}`),
    `${t.bestaetigung.zustellung}: ${b.lieferung === 0 ? t.bestaetigung.gratis : euro(b.lieferung, loc)}`,
    `${t.bestaetigung.gesamt}: ${euro(b.gesamt, loc)}`,
  ].join('\n')
  const betreff = { neu: t.bestaetigung.betreff, geaendert: t.aenderung.betreff, abo: t.abo.bestellungBetreff }[art]
  const danke = { neu: t.bestaetigung.danke, geaendert: t.aenderung.danke, abo: t.abo.bestellungDanke }[art]
  const aboTeil = abo
    ? [...(abo.gekuerzt ? [t.abo.gekuerzt] : []), art === 'neu' ? ersetze(abo.unbestaetigt ? t.abo.bitteBestaetigen : t.abo.bestaetigung, { ...w, wochentag: wochentag(b.liefertag, loc) }) : t.abo.verwalten, { link: abo.link }]
    : []
  return mitAntwort(zusammensetzen(b.kunde.email, ersetze(betreff, w), [
    ersetze(t.bestaetigung.hallo, w),
    ersetze(danke, w),
    positionen,
    ersetze(t.bestaetigung.zahlung, { art: t.zahlart[b.zahlung] }),
    ersetze(t.bestaetigung.adresse, { adresse }),
    ...(b.hinweis ? [ersetze(t.bestaetigung.hinweis, { hinweis: b.hinweis })] : []),
    ...(b.ausserhalbGebiet ? [t.bestaetigung.ausserhalb] : []),
    ersetze(t.bestaetigung.link, w),
    { link },
    ...aboTeil,
    ...(wieder && !abo ? [t.bestaetigung.wieder, { link: wieder }] : []),
    ...fragen(t, b.kontakt),
    ersetze(t.fuss, w),
  ], b.marke), b.kontakt)
}

type AboMailArt = 'pausiert' | 'fortgesetzt' | 'geaendert' | 'gekuendigt' | 'ausgefallen' | 'geschlossen' | 'eingestellt' | 'bestaetigt' | 'beendet'

/** Nachrichten rund ums Abo: Bestätigung einer Aktion oder „diesmal ausverkauft“. */
export function aboMail(
  a: { baeckereiName: string; sprache: 'de' | 'en'; kunde: { name: string; email: string }; wochentag: number; kontakt?: MailKontakt | null; marke?: MailMarke | null },
  art: AboMailArt, werte: { tag?: Date; bis?: Date; link?: string },
): Mail {
  const t = TEXTE[a.sprache]
  const loc = locale(a.sprache)
  // Ein Datum mit dem richtigen Wochentag, nur für seinen Namen (1. November 2026 war ein Sonntag).
  const w = {
    baeckerei: a.baeckereiName, name: a.kunde.name,
    wochentag: wochentag(new Date(2026, 10, 1 + a.wochentag), loc),
    tag: werte.tag ? datumLang(werte.tag, loc) : '', bis: werte.bis ? datumKurz(werte.bis, loc) : '',
  }
  const betreff = art === 'ausgefallen' || art === 'geschlossen' ? t.abo.ausgefallenBetreff : t.abo.betreff
  return mitAntwort(zusammensetzen(a.kunde.email, ersetze(betreff, w), [
    ersetze(t.bestaetigung.hallo, w),
    ersetze(t.abo[art], w),
    ...(werte.link ? [t.abo.verwalten, { link: werte.link }] : []),
    ...fragen(t, a.kontakt),
    ersetze(t.fuss, w),
  ], a.marke), a.kontakt)
}

export function stornoMail(b: Pick<MailBestellung, 'nummer' | 'baeckereiName' | 'sprache' | 'liefertag' | 'kunde' | 'kontakt' | 'marke'>, von: 'kunde' | 'baeckerei'): Mail {
  const t = TEXTE[b.sprache]
  const w = { baeckerei: b.baeckereiName, tag: datumLang(b.liefertag, locale(b.sprache)), nummer: b.nummer, name: b.kunde.name }
  return mitAntwort(zusammensetzen(b.kunde.email, ersetze(t.storno.betreff, w), [
    ersetze(t.bestaetigung.hallo, w),
    ersetze(von === 'kunde' ? t.storno.kunde : t.storno.baeckerei, w),
    ...fragen(t, b.kontakt),
    ersetze(t.fuss, w),
  ], b.marke), b.kontakt)
}

/** Am Vorabend: „morgen kommt dein Frühstück“. Ohne Link – ändern geht dann nicht mehr. */
export function erinnerungsMail(b: Pick<MailBestellung, 'baeckereiName' | 'sprache' | 'liefertag' | 'zeit' | 'kunde' | 'positionen' | 'gesamt' | 'zahlung' | 'adresse' | 'nummer' | 'kontakt' | 'marke'>): Mail {
  const t = TEXTE[b.sprache]
  const loc = locale(b.sprache)
  const w = { baeckerei: b.baeckereiName, tag: datumLang(b.liefertag, loc), zeit: b.zeit, name: b.kunde.name, nummer: b.nummer }
  return mitAntwort(zusammensetzen(b.kunde.email, ersetze(t.erinnerung.betreff, w), [
    ersetze(t.bestaetigung.hallo, w),
    ersetze(t.erinnerung.text, w),
    [ersetze(t.bestaetigung.positionen, w), ...b.positionen.map((p) => `${p.menge}× ${p.name}`), `${t.bestaetigung.gesamt}: ${euro(b.gesamt, loc)}`].join('\n'),
    ersetze(t.bestaetigung.zahlung, { art: t.zahlart[b.zahlung] }),
    ersetze(t.bestaetigung.adresse, { adresse: adresseText(b.adresse) }),
    t.erinnerung.abbestellen,
    ...fragen(t, b.kontakt),
    ersetze(t.fuss, w),
  ], b.marke), b.kontakt)
}

/**
 * An die Bäckerei: neue, geänderte oder von der Kundschaft stornierte Bestellung. In der
 * Sprache der Bäckerei, nicht der Kundschaft.
 */
export function baeckereiMail(
  an: string,
  sprache: 'de' | 'en',
  art: 'neu' | 'geaendert' | 'storniert',
  b: Pick<MailBestellung, 'nummer' | 'liefertag' | 'zeit' | 'kunde' | 'adresse' | 'positionen' | 'gesamt' | 'zahlung' | 'ausserhalbGebiet'> & { abo?: boolean },
  link: string,
): Mail {
  const t = TEXTE[sprache]
  const loc = locale(sprache)
  const w = { tag: datumLang(b.liefertag, loc), nummer: b.nummer }
  return zusammensetzen(an, ersetze(t.baeckerei[art], w), [
    ersetze(t.baeckerei.zeile, { name: b.kunde.name, adresse: adresseText(b.adresse), zeit: b.zeit, betrag: euro(b.gesamt, loc), art: t.zahlart[b.zahlung] }),
    b.positionen.map((p) => `${p.menge}× ${p.name}`).join('\n'),
    ...(b.ausserhalbGebiet ? [t.baeckerei.ausserhalb] : []),
    ...(b.abo ? [t.baeckerei.abo] : []),
    t.baeckerei.link,
    { link },
    t.baeckerei.fuss,
  ])
}

/**
 * Ein Abo ohne E-Mail-Adresse ist ausgefallen (ausverkauft, Tag voll). Die Kundschaft erfährt das
 * sonst von niemandem – also bekommt die Bäckerei Bescheid, mit Telefonnummer, falls vorhanden.
 */
export function aboAusfallMail(
  an: string,
  sprache: 'de' | 'en',
  a: { name: string; telefon: string; adresse: MailBestellung['adresse']; tag: Date },
  link: string,
): Mail {
  const t = TEXTE[sprache]
  const w = { name: a.name, tag: datumLang(a.tag, locale(sprache)), adresse: adresseText(a.adresse), telefon: a.telefon }
  return zusammensetzen(an, ersetze(t.baeckerei.aboAusgefallen, w), [
    ersetze(t.baeckerei.aboAusgefallenText, w),
    ...(a.telefon ? [ersetze(t.baeckerei.aboTelefon, w)] : []),
    t.baeckerei.link,
    { link },
    t.baeckerei.fuss,
  ])
}

/** Name, Kontakt und Aussehen der Bäckerei in E-Mails an eine Firma. */
interface FirmenPost { baeckereiName: string; kontakt: MailKontakt | null; marke: MailMarke | null; firma: FirmenDaten }

/** Der geheime Bestell-Link für eine Firma: beim Anlegen oder nachdem die Bäckerei ihn erneuert hat. */
export function firmenLinkMail(p: FirmenPost, art: 'neu' | 'erneuert', link: string): Mail {
  const t = TEXTE[p.firma.sprache]
  const w = { baeckerei: p.baeckereiName, name: p.firma.ansprechperson || p.firma.name, firma: p.firma.name }
  return mitAntwort(zusammensetzen(p.firma.email, ersetze(t.firma.linkBetreff, w), [
    ersetze(t.bestaetigung.hallo, w),
    ersetze(art === 'neu' ? t.firma.linkNeu : t.firma.linkErneuert, w),
    { link },
    t.firma.linkHinweis,
    ...fragen(t, p.kontakt),
    ersetze(t.firma.fuss, w),
  ], p.marke), p.kontakt)
}

/** An eine Firma: Bestellung für einen Ort und Tag neu, geändert oder von ihr selbst storniert. */
export function firmenMail(
  b: MailBestellung & { anrede: string; firmaOrtName?: string }, art: 'neu' | 'geaendert' | 'storniert', werte: { link: string; schluss: string },
): Mail {
  const t = TEXTE[b.sprache]
  const loc = locale(b.sprache)
  const w = { baeckerei: b.baeckereiName, tag: datumLang(b.liefertag, loc), zeit: b.zeit, nummer: b.nummer, name: b.anrede, schluss: werte.schluss }
  const betreff = { neu: t.firma.neuBetreff, geaendert: t.firma.geaendertBetreff, storniert: t.firma.storniertBetreff }[art]
  const details = art === 'storniert' ? [] : [
    [
      ersetze(t.firma.positionen, w),
      ...b.positionen.map((p) => `${p.menge}× ${p.name} – ${euro(p.preis * p.menge, loc)}`),
      `${t.bestaetigung.gesamt}: ${euro(b.gesamt, loc)}`,
    ].join('\n'),
    ersetze(t.firma.zahlung, w),
    ersetze(t.bestaetigung.adresse, { adresse: `${b.firmaOrtName ? `${b.firmaOrtName}, ` : ''}${adresseText(b.adresse)}` }),
    ...(b.hinweis ? [ersetze(t.firma.hinweis, { hinweis: b.hinweis })] : []),
  ]
  return mitAntwort(zusammensetzen(b.kunde.email, ersetze(betreff, w), [
    ersetze(t.bestaetigung.hallo, w),
    ersetze(t.firma[art], w),
    ...details,
    ersetze(t.firma.link, w),
    { link: werte.link },
    ...fragen(t, b.kontakt),
    ersetze(t.firma.fuss, w),
  ], b.marke), b.kontakt)
}

/** Die Bäckerei hat eine Bestellung der Firma storniert. */
export function firmenStornoMail(b: Pick<MailBestellung, 'nummer' | 'baeckereiName' | 'sprache' | 'liefertag' | 'kunde' | 'kontakt' | 'marke'>): Mail {
  const t = TEXTE[b.sprache]
  const w = { baeckerei: b.baeckereiName, tag: datumLang(b.liefertag, locale(b.sprache)), nummer: b.nummer, name: b.kunde.name }
  return mitAntwort(zusammensetzen(b.kunde.email, ersetze(t.firma.storniertBetreff, w), [
    ersetze(t.bestaetigung.hallo, w),
    ersetze(t.firma.abgesagt, w),
    ...fragen(t, b.kontakt),
    ersetze(t.firma.fuss, w),
  ], b.marke), b.kontakt)
}

/** Der Wochenplan zum Lesen: je Ort ein Absatz, Tage mit gleichem Korb in einer Zeile. */
function planText(f: Pick<FirmenDaten, 'orte'>, d: Dauer, t: Texte, loc: string): string[] {
  const tag = (w: number) => wochentagKurz(new Date(2026, 10, 1 + w), loc)
  const orte = f.orte.flatMap((o) => {
    const zeilen = planZeilen(d.plan[o.id])
    if (!zeilen.length) return []
    return [[
      `${o.name ? `${o.name}, ` : ''}${adresseText(o)}:`,
      ...zeilen.map((z) => `${tageKurz(z.tage, tag)}: ${Object.entries(z.korb).map(([pid, n]) => `${n}× ${d.namen[pid] ?? pid}`).join(', ')}`),
    ].join('\n')]
  })
  return [...orte, ...(d.pause ? [ersetze(t.firma.dauerPause, zeitraum(d.pause, loc))] : [])]
}
const zeitraum = (z: { von: string; bis: string }, loc: string) => ({ von: datumLang(ausSchluessel(z.von)!, loc), bis: datumLang(ausSchluessel(z.bis)!, loc) })

/**
 * An eine Firma: ihr Wochenplan ist gespeichert, beendet, von der Bäckerei angehalten oder läuft wieder. `link` gibt
 * es nur, wenn sie ihn gerade selbst benutzt hat – gespeichert ist davon bloß der Hash.
 */
export function dauerMail(p: FirmenPost, art: 'neu' | 'geaendert' | 'beendet' | 'angehalten' | 'wieder', d: Dauer, link: string | null): Mail {
  const t = TEXTE[p.firma.sprache]
  const loc = locale(p.firma.sprache)
  const w = { baeckerei: p.baeckereiName, name: p.firma.ansprechperson || p.firma.name }
  const g = { neu: 'Neu', geaendert: 'Geaendert', beendet: 'Beendet', angehalten: 'Angehalten', wieder: 'Wieder' } as const
  const laeuft = art !== 'beendet' && art !== 'angehalten'
  return mitAntwort(zusammensetzen(p.firma.email, ersetze(t.firma[`dauer${g[art]}Betreff`], w), [
    ersetze(t.bestaetigung.hallo, w),
    ersetze(t.firma[`dauer${g[art]}`], w),
    ...(laeuft ? [...planText(p.firma, d, t, loc), t.firma.dauerRegel, ersetze(t.firma.dauerZahlung, w)] : [t.firma.dauerRest]),
    ...(link ? [t.firma.dauerLink, { link }] : laeuft ? [t.firma.dauerOhneLink] : []),
    ...fragen(t, p.kontakt),
    ersetze(t.firma.fuss, w),
  ], p.marke), p.kontakt)
}

export type DauerAbweichung =
  | { art: 'geschlossen'; von: string; bis: string }
  | { art: 'fehlt'; tag: Date; name: string }
  | { art: 'knapp'; tag: Date; name: string; menge: number; statt: number }

/** An eine Firma: Aus dem Wochenplan kommt etwas nicht oder nicht ganz. */
export function dauerAbweichungMail(p: FirmenPost, liste: DauerAbweichung[]): Mail {
  const t = TEXTE[p.firma.sprache]
  const loc = locale(p.firma.sprache)
  const w = { baeckerei: p.baeckereiName, name: p.firma.ansprechperson || p.firma.name }
  return mitAntwort(zusammensetzen(p.firma.email, ersetze(t.firma.dauerAbweichungBetreff, w), [
    ersetze(t.bestaetigung.hallo, w),
    ersetze(t.firma.dauerAbweichung, w),
    liste.map((a) => {
      if (a.art === 'geschlossen') return ersetze(a.von === a.bis ? t.firma.dauerZuTag : t.firma.dauerZu, { ...w, ...zeitraum(a, loc) })
      const werte = { tag: datumLang(a.tag, loc), produkt: a.name }
      return a.art === 'fehlt' ? ersetze(t.firma.dauerFehlt, werte) : ersetze(t.firma.dauerKnapp, { ...werte, menge: String(a.menge), statt: String(a.statt) })
    }).join('\n'),
    ...fragen(t, p.kontakt),
    ersetze(t.firma.fuss, w),
  ], p.marke), p.kontakt)
}

/** An die Bäckerei: Eine Firma hat ihren Wochenplan geändert. Die Bestellungen daraus melden sich nicht einzeln. */
export function dauerBaeckereiMail(an: string, sprache: 'de' | 'en', f: FirmenDaten, art: 'neu' | 'geaendert' | 'beendet', d: Dauer, link: string): Mail {
  const t = TEXTE[sprache]
  const w = { name: f.name }
  const betreff = { neu: t.baeckerei.dauerNeu, geaendert: t.baeckerei.dauerGeaendert, beendet: t.baeckerei.dauerBeendet }[art]
  return zusammensetzen(an, ersetze(betreff, w), [
    ersetze(art === 'beendet' ? t.baeckerei.dauerBeendetText : t.baeckerei.dauerText, w),
    ...(art === 'beendet' ? [] : planText(f, d, t, locale(sprache))),
    t.baeckerei.dauerLink,
    { link },
    t.baeckerei.fuss,
  ])
}

/** Die Bäckerei hört bei Semmelpost auf: Der Link der Firma gilt nicht mehr. */
export function firmenEndeMail(p: FirmenPost): Mail {
  const t = TEXTE[p.firma.sprache]
  const w = { baeckerei: p.baeckereiName, name: p.firma.ansprechperson || p.firma.name }
  return mitAntwort(zusammensetzen(p.firma.email, ersetze(t.firma.linkBetreff, w), [
    ersetze(t.bestaetigung.hallo, w),
    ersetze(t.firma.ende, w),
    ...fragen(t, p.kontakt),
    ersetze(t.firma.fuss, w),
  ], p.marke), p.kontakt)
}

/** Einladung ins Team einer Bäckerei – in der Sprache der Bäckerei. */
export function einladungsMail(e: {
  an: string; baeckereiName: string; sprache: 'de' | 'en'; rolle: 'inhaber' | 'mitarbeit'; rechte: string[]; ablauf: Date; link: string
}): Mail {
  const t = TEXTE[e.sprache]
  const loc = locale(e.sprache)
  const w = { baeckerei: e.baeckereiName, rolle: t.einladung.rollen[e.rolle], ablauf: datumKurz(e.ablauf, loc) }
  const bereiche = e.rechte.map((r) => t.einladung.bereiche[r as keyof typeof t.einladung.bereiche]).filter(Boolean).join(', ')
  return zusammensetzen(e.an, ersetze(t.einladung.betreff, w), [
    ersetze(t.einladung.text, w),
    ...(e.rolle === 'mitarbeit' && bereiche ? [ersetze(t.einladung.rechte, { rechte: bereiche })] : []),
    ersetze(t.einladung.link, w),
    { link: e.link },
    t.einladung.hinweis,
  ])
}
