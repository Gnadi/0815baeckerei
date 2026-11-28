import deTexte from '../../src/locales/de/mail.json'
import enTexte from '../../src/locales/en/mail.json'
import { datumLang, euro, locale } from '../../src/shared/format'

// E-Mails gehen über die Firebase-Erweiterung „Trigger Email“ (firestore-send-email): Ein
// Dokument in `mail/` wird verschickt. Absender und SMTP-Zugang stehen in der Erweiterung,
// nicht hier. Die Texte liegen bei den anderen Übersetzungen (src/locales/*/mail.json).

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
  zahlung: 'bar' | 'karte'
  ausserhalbGebiet: boolean
}

interface Mail {
  to: string
  message: { subject: string; text: string; html: string }
}

/** Ein Absatz pro Zeile; im HTML wird alles Eingegebene maskiert. */
function zusammensetzen(to: string, betreff: string, zeilen: (string | { link: string })[]): Mail {
  const text = zeilen.map((z) => (typeof z === 'string' ? z : z.link)).join('\n\n')
  const inhalt = zeilen
    .map((z) => (typeof z === 'string' ? `<p>${html(z).replace(/\n/g, '<br>')}</p>` : `<p><a href="${html(z.link)}">${html(z.link)}</a></p>`))
    .join('')
  return { to, message: { subject: betreff, text, html: `<div style="font-family:Georgia,serif;font-size:16px;line-height:1.5;color:#24211d">${inhalt}</div>` } }
}

export function bestaetigungsMail(b: MailBestellung, link: string, schluss: string): Mail {
  const t = TEXTE[b.sprache]
  const loc = locale(b.sprache)
  const tag = datumLang(b.liefertag, loc)
  const w = { baeckerei: b.baeckereiName, tag, zeit: b.zeit, name: b.kunde.name, nummer: b.nummer, schluss }
  const adresse = `${b.adresse.strasse} ${b.adresse.hausnummer}${b.adresse.stock ? `/${b.adresse.stock}` : ''}, ${b.adresse.plz}`
  const positionen = [
    ersetze(t.bestaetigung.positionen, w),
    ...b.positionen.map((p) => `${p.menge}× ${p.name} – ${euro(p.preis * p.menge, loc)}`),
    `${t.bestaetigung.zustellung}: ${b.lieferung === 0 ? t.bestaetigung.gratis : euro(b.lieferung, loc)}`,
    `${t.bestaetigung.gesamt}: ${euro(b.gesamt, loc)}`,
  ].join('\n')
  return zusammensetzen(b.kunde.email, ersetze(t.bestaetigung.betreff, w), [
    ersetze(t.bestaetigung.hallo, w),
    ersetze(t.bestaetigung.danke, w),
    positionen,
    ersetze(t.bestaetigung.zahlung, { art: t.zahlart[b.zahlung] }),
    ersetze(t.bestaetigung.adresse, { adresse }),
    ...(b.hinweis ? [ersetze(t.bestaetigung.hinweis, { hinweis: b.hinweis })] : []),
    ...(b.ausserhalbGebiet ? [t.bestaetigung.ausserhalb] : []),
    ersetze(t.bestaetigung.link, w),
    { link },
    ersetze(t.fuss, w),
  ])
}

export function stornoMail(b: Pick<MailBestellung, 'nummer' | 'baeckereiName' | 'sprache' | 'liefertag' | 'kunde'>, von: 'kunde' | 'baeckerei'): Mail {
  const t = TEXTE[b.sprache]
  const w = { baeckerei: b.baeckereiName, tag: datumLang(b.liefertag, locale(b.sprache)), nummer: b.nummer, name: b.kunde.name }
  return zusammensetzen(b.kunde.email, ersetze(t.storno.betreff, w), [
    ersetze(t.bestaetigung.hallo, w),
    ersetze(von === 'kunde' ? t.storno.kunde : t.storno.baeckerei, w),
    ersetze(t.fuss, w),
  ])
}
