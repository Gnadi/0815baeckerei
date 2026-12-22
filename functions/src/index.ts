import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'
import { getAuth } from 'firebase-admin/auth'
import { onDocumentCreated, onDocumentWritten } from 'firebase-functions/firestore'
import { onSchedule } from 'firebase-functions/scheduler'
import { HttpsError, onCall, type FunctionsErrorCode } from 'firebase-functions/https'
import { setGlobalOptions } from 'firebase-functions/options'
import { logger } from 'firebase-functions'
import { defineBoolean, defineSecret, defineString } from 'firebase-functions/params'
import { createTransport } from 'nodemailer'
import { aendereAdresse, raeumeWeiterleitungenAuf } from './adresse'
import { legeBaeckereiAn } from './anlegen'
import { loescheBaeckerei, loescheKonto } from './loeschen'
import { RECHTSTEXTE_VERSION } from '../../src/shared/recht'
import { raeumeAuf } from './aufraeumen'
import { LOESCHFRISTEN } from '../../src/shared/fristen'
import { aendereAbo, aendereAboAlsBaeckerei, fuehreAbosAus, sieheAbo } from './abo'
import { trageEin } from './eintragen'
import { aendere, bestelle, erinnere, sieheBestellung, storniere } from './bestellung'
import { aendereMitglied, entferneMitglied, ladeEin, nimmAn, sieheEinladung, zieheEinladungZurueck, type Anrufer, type TeamErgebnis } from './team'
import { spiegeleSeite } from './spiegel'
import { drossle, GRENZEN, ipBereich } from './drossel'
import { ladeBild, listeFotos, loescheFoto, speichereFoto, type Ablage, type BildFehler } from './fotos'
import { kundendatenAuskunft, loescheKundendaten } from './kundendaten'
import { ohneAdressen, versende, wiederhole, type Postausgang } from './versand'

// Alle Functions in Frankfurt, nahe bei den Bäckereien. Die Firestore-Trigger müssen in der
// Region der Datenbank laufen: Liegt sie woanders (z. B. eur3), ist das hier anzupassen.
// Je Instanz mehrere Anfragen zugleich (Gen 2 kann das ab einer ganzen CPU): Sonst bedienten zehn Instanzen
// zur Abendspitze vor dem Bestellschluss nur zehn Bestellungen gleichzeitig. `maxInstances` bleibt die
// Kostenbremse gegen Missbrauch.
setGlobalOptions({ region: 'europe-west3', maxInstances: 10, cpu: 1, concurrency: 40 })

initializeApp()
const db = getFirestore()

/**
 * Wohin Links in E-Mails führen. Aus der Konfiguration, nie aus der Anfrage: Sonst könnte
 * jemand Bestätigungen mit einem fremden Link über unseren Absender verschicken.
 * Im Emulator setzt functions/.env.demo-semmelpost die lokale Adresse.
 */
const BAECKEREI_URL = defineString('BAECKEREI_URL', { default: 'https://{slug}.semmelpost.at' })
const urlVon = (slug: string) => BAECKEREI_URL.value().replace('{slug}', slug)

/**
 * Firebase App Check für die Aufrufe ohne Anmeldung: Ist es eingeschaltet, nimmt bestellen
 * nur Anfragen aus der echten Seite an (reCAPTCHA Enterprise im Browser), keine Skripte.
 * Standardmäßig an: Ein vergessener Eintrag soll den Schutz nicht still abschalten. Nur der
 * Emulator schaltet es aus (functions/.env.demo-semmelpost).
 */
const APP_CHECK_PFLICHT = defineBoolean('APP_CHECK_PFLICHT', { default: true })

/**
 * E-Mail-Versand über Brevo (SMTP). Der Schlüssel liegt im Secret Manager
 * (`firebase functions:secrets:set BREVO_SMTP_KEY`), der Login und der Absender sind Parameter.
 * Der Absender steht hier, nie im Dokument in `mail/`.
 */
const BREVO_SMTP_KEY = defineSecret('BREVO_SMTP_KEY')
const BREVO_SMTP_LOGIN = defineString('BREVO_SMTP_LOGIN', { default: '' })
const MAIL_ABSENDER = defineString('MAIL_ABSENDER', { default: 'Semmelpost <bestellung@semmelpost.at>' })

/**
 * Der Postausgang, oder null im Emulator ohne Schlüssel: Dort bleiben die E-Mails als Dokumente
 * in `mail/` liegen und sind in der Emulator-Oberfläche zu lesen. Im echten Projekt ohne
 * Schlüssel schlägt der Versand fehl und steht im Dokument und im Log.
 */
function postausgang(): Postausgang | null {
  // trim: Beim Einfügen rutschen gern ein Leerzeichen oder Zeilenumbruch mit, dann lehnt Brevo mit 535 ab.
  const schluessel = BREVO_SMTP_KEY.value().trim()
  const login = BREVO_SMTP_LOGIN.value().trim()
  if (!schluessel && process.env.FUNCTIONS_EMULATOR === 'true') return null
  if (!login && process.env.FUNCTIONS_EMULATOR !== 'true') logger.error('BREVO_SMTP_LOGIN fehlt – in functions/.env.<projekt> eintragen (README, E-Mails)')
  const smtp = createTransport({
    host: 'smtp-relay.brevo.com',
    port: 587,
    requireTLS: true,
    auth: { user: login, pass: schluessel },
    // Kurze Zeitgrenzen: Hängt Brevo, soll die regelmäßige Function nicht minutenlang warten,
    // sondern die E-Mail auf RETRY lassen und mit dem Rest weitermachen.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  })
  return {
    senden: async (mail) => {
      try {
        await smtp.sendMail(mail)
      } catch (fehler) {
        // Hilft bei „535 Authentication failed“, ohne das Geheimnis zu verraten: der Login ist
        // kein Geheimnis, vom Schlüssel nur Länge und ob es ein API- statt SMTP-Schlüssel ist.
        logger.error('SMTP-Versand fehlgeschlagen', { login, schluesselLaenge: schluessel.length, istApiSchluessel: schluessel.startsWith('xkeysib-'), fehler: ohneAdressen(String((fehler as Error)?.message ?? fehler)) })
        throw fehler
      }
    },
  }
}

function pruefeAppCheck(anfrage: { app?: unknown }) {
  if (APP_CHECK_PFLICHT.value() && !anfrage.app) throw new HttpsError('failed-precondition', 'app-check')
}

/**
 * Die IP-Adresse für die Drossel. Cloud Functions laufen hinter dem Google-Load-Balancer, der
 * die Adresse des Gegenübers als letzten Eintrag an X-Forwarded-For anhängt; frühere Einträge
 * könnte der Aufrufer selbst schicken, deshalb zählt nur der letzte.
 */
function ipVon(req: { ip?: string; headers: Record<string, string | string[] | undefined> }): string {
  const kette = String(req.headers['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  return ipBereich(kette.at(-1) ?? req.ip ?? 'unbekannt')
}

/**
 * Öffentliche URL eines Logos in Storage. Bucket aus der Projektkonfiguration; im Emulator
 * zeigt sie auf den Storage-Emulator. Die Storage-Regeln erlauben das Lesen von Logos öffentlich.
 */
function logoUrl(pfad: string): string {
  const konfig = JSON.parse(process.env.FIREBASE_CONFIG ?? '{}') as { storageBucket?: string }
  const bucket = konfig.storageBucket ?? `${process.env.GCLOUD_PROJECT}.appspot.com`
  const emulator = process.env.FIREBASE_STORAGE_EMULATOR_HOST
  const basis = emulator ? `http://${emulator}` : 'https://firebasestorage.googleapis.com'
  return `${basis}/v0/b/${bucket}/o/${encodeURIComponent(pfad)}?alt=media`
}

/**
 * Legt eine Bäckerei mit Adresse an. Nur mit bestätigter E-Mail-Adresse: Über sie läuft das
 * Zurücksetzen des Passworts, und ohne Bestätigung könnte man eine Adresse mit einer fremden
 * oder erfundenen E-Mail belegen.
 */
export const baeckereiAnlegen = onCall(async (anfrage) => {
  if (!anfrage.auth) throw new HttpsError('unauthenticated', 'nicht-angemeldet')
  if (anfrage.auth.token.email_verified !== true) throw new HttpsError('failed-precondition', 'email-nicht-bestaetigt')
  // Ohne Zustimmung zur aktuellen Fassung von Nutzungsbedingungen und AVV keine Bäckerei: Der AVV
  // kommt elektronisch mit diesem Klick zustande (src/shared/recht.ts).
  if ((anfrage.data as { zustimmung?: unknown } | null)?.zustimmung !== RECHTSTEXTE_VERSION) throw new HttpsError('failed-precondition', 'zustimmung-fehlt')
  const ergebnis = await legeBaeckereiAn(db, anfrage.auth.uid, anfrage.data, new Date(), String(anfrage.auth.token.email ?? ''))
  if (!ergebnis.ok) {
    const code = ergebnis.grund === 'adresse-vergeben' || ergebnis.grund === 'schon-eine-baeckerei' ? 'already-exists' : 'invalid-argument'
    throw new HttpsError(code, ergebnis.grund)
  }
  return { baeckereiId: ergebnis.baeckereiId, slug: ergebnis.slug }
})

/**
 * Der Spiegel baut die öffentliche Seite jedes Mal ganz aus der Quelle neu, ein zweiter Lauf schadet also nie.
 * Deshalb `retry`: Scheitert ein Lauf (Konflikt beim Umsortieren, kurzer Ausfall), bliebe der Zettel sonst bis
 * zur nächsten Änderung veraltet, und Bestellungen würden gegen den alten Stand geprüft. Ereignisse, die älter
 * als eine Stunde sind, verwirft er, damit ein dauerhafter Fehler nicht tagelang wiederholt wird.
 */
async function spiegele(id: string, zeit: string) {
  if (Date.now() - Date.parse(zeit) > 60 * 60 * 1000) {
    logger.error('Spiegel aufgegeben', { baeckereiId: id, ereignis: zeit })
    return
  }
  await spiegeleSeite(db, id, logoUrl)
}

export const seiteSpiegeln = onDocumentWritten({ document: 'baeckereien/{id}', retry: true }, (ereignis) =>
  spiegele(ereignis.params.id, ereignis.time))

export const seiteSpiegelnProdukt = onDocumentWritten({ document: 'baeckereien/{id}/produkte/{produktId}', retry: true }, (ereignis) =>
  spiegele(ereignis.params.id, ereignis.time))

/** Verschickt jedes neue Dokument in `mail/` (Ersatz für die Erweiterung „Trigger Email“). */
export const mailVersenden = onDocumentCreated({ document: 'mail/{id}', secrets: [BREVO_SMTP_KEY] }, async (ereignis) => {
  const post = postausgang()
  if (!post) return
  const ergebnis = await versende(db, ereignis.params.id, post, MAIL_ABSENDER.value())
  // Endgültig verloren ist eine E-Mail erst bei 'aufgegeben' oder 'ungueltig': Das ist ein Fehler mit Stacktrace,
  // damit Error Reporting ihn zählt und der Alarm aus docs/BETRIEB.md anschlägt. 'spaeter' holt regelmaessig nach.
  if (ergebnis === 'aufgegeben' || ergebnis === 'ungueltig') logger.error(new Error(`E-Mail nicht verschickt (${ergebnis})`), { id: ereignis.params.id, ergebnis })
  else if (ergebnis === 'spaeter') logger.warn('E-Mail später', { id: ereignis.params.id })
})

const BESTELL_CODES: Record<string, FunctionsErrorCode> = {
  'eingabe-ungueltig': 'invalid-argument',
  'korb-leer': 'invalid-argument',
  'zahlung-ungueltig': 'invalid-argument',
  'zeit-ungueltig': 'invalid-argument',
  'baeckerei-fehlt': 'not-found',
  'produkt-fehlt': 'failed-precondition',
  'tag-nicht-bestellbar': 'failed-precondition',
  'zu-spaet': 'failed-precondition',
  'nicht-gefunden': 'not-found',
  voll: 'resource-exhausted',
  'abo-schon-da': 'already-exists',
  'zu-wenig': 'resource-exhausted',
  'zu-viele-bestellungen': 'resource-exhausted',
  gedrosselt: 'resource-exhausted',
  'nicht-erlaubt': 'permission-denied',
}

/**
 * Eine Bestellung vom Zettel, ohne Konto. Alles wird gegen die veröffentlichte Seite
 * geprüft (functions/src/bestellung.ts). Antwortet mit Nummer und dem Schlüssel für den
 * Link zum Ansehen und Stornieren, den auch die Bestätigungs-E-Mail enthält.
 */
export const bestellen = onCall(async (anfrage) => {
  pruefeAppCheck(anfrage)
  if (!(await drossle(db, GRENZEN.bestellenJeIp, ipVon(anfrage.rawRequest)))) throw new HttpsError('resource-exhausted', 'gedrosselt')
  const e = await bestelle(db, anfrage.data, { url: urlVon })
  if (!e.ok) throw new HttpsError(BESTELL_CODES[e.grund] ?? 'invalid-argument', e.grund, { produkte: e.produkte ?? [] })
  // Den Schlüssel des Abos bekommt nur die E-Mail: Mit ihm wird das Abo bestätigt (Double-Opt-In), und
  // das soll nur können, wem die Adresse gehört – nicht, wer sie in den Zettel getippt hat.
  return { id: e.id, nummer: e.nummer, schluessel: e.token }
})

/**
 * Die Bäckerei trägt eine Bestellung (oder ein Abo) für Kundschaft ein, die anruft oder im
 * Geschäft bestellt – nur angemeldet und mit dem Recht „bestellungen“ (functions/src/eintragen.ts).
 */
export const bestellungEintragen = onCall(async (anfrage) => {
  if (!anfrage.auth) throw new HttpsError('unauthenticated', 'nicht-angemeldet')
  // Mit E-Mail verschickt jeder Eintrag eine Bestätigung an eine frei gewählte Adresse: je Konto begrenzt
  // (drossel.ts). Gezählt wird je Konto, damit kein fremdes Konto das Kontingent einer Bäckerei aufbraucht.
  const email = (anfrage.data as { daten?: { email?: unknown } } | undefined)?.daten?.email
  if (typeof email === 'string' && email.trim() && !(await drossle(db, GRENZEN.eintragenJeKonto, anfrage.auth.uid))) {
    throw new HttpsError('resource-exhausted', 'gedrosselt')
  }
  const e = await trageEin(db, anfrage.auth.uid, anfrage.data, { url: urlVon })
  if (!e.ok) throw new HttpsError(BESTELL_CODES[e.grund] ?? 'invalid-argument', e.grund, { produkte: e.produkte ?? [] })
  return { id: e.id, nummer: e.nummer }
})

export const bestellungAnsehen = onCall(async (anfrage) => {
  const ansicht = await sieheBestellung(db, anfrage.data?.id, anfrage.data?.schluessel)
  if (!ansicht) throw new HttpsError('not-found', 'nicht-gefunden')
  return ansicht
})

/** Mit dem Schlüssel aus der E-Mail (Kundschaft) oder angemeldet als Mitglied der Bäckerei. */
export const bestellungStornieren = onCall(async (anfrage) => {
  // Stornos durch die Bäckerei (ohne Schlüssel) schicken eine E-Mail an die Kundschaft: je Konto begrenzt.
  if (anfrage.auth && !anfrage.data?.schluessel && !(await drossle(db, GRENZEN.stornierenJeKonto, anfrage.auth.uid))) {
    throw new HttpsError('resource-exhausted', 'gedrosselt')
  }
  const e = await storniere(db, anfrage.data?.id, { token: anfrage.data?.schluessel, uid: anfrage.auth?.uid }, new Date(), { url: urlVon })
  if (!e.ok) throw new HttpsError(e.grund === 'nicht-gefunden' ? 'not-found' : 'failed-precondition', e.grund)
  return { ok: true }
})

/** Korb, Lieferfenster, Notiz und Erinnerung ändern – mit dem Schlüssel aus der E-Mail, bis zum Bestellschluss. */
export const bestellungAendern = onCall(async (anfrage) => {
  const e = await aendere(db, anfrage.data?.id, anfrage.data?.schluessel, anfrage.data?.aenderung, { url: urlVon })
  if (!e.ok) throw new HttpsError(BESTELL_CODES[e.grund] ?? 'invalid-argument', e.grund, { produkte: e.produkte ?? [] })
  return { ok: true }
})

/**
 * Ein Schritt der regelmäßigen Arbeit. Ein Fehler darin wird geloggt, hält die anderen Schritte
 * aber nicht auf: Sonst bliebe nach einem kaputten Abo auch der Mail-Versand und das Löschen
 * nach Frist (DSGVO) liegen – in jeder Runde wieder.
 */
async function schritt<T>(name: string, arbeit: () => Promise<T>, melden: (ergebnis: T) => void): Promise<void> {
  try {
    melden(await arbeit())
  } catch (fehler) {
    logger.error(`regelmaessig: ${name} fehlgeschlagen`, fehler instanceof Error ? fehler : new Error(String(fehler)))
  }
}

/**
 * Regelmäßige Arbeit in Wiener Zeit, alle 15 Minuten: Bestellungen aus Abos anlegen, sobald
 * ihr Liefertag bestellbar ist, und Erinnerungen am Vorabend verschicken (kurz nach dem
 * Bestellschluss bzw. ab 17 Uhr). Abos zuerst, damit ihre Bestellungen mit erinnert werden.
 * Die Zeitgrenze liegt weit über einer üblichen Runde, damit ein Tag mit vielen fälligen Abos
 * die späteren Schritte nicht abschneidet.
 */
export const regelmaessig = onSchedule({ schedule: 'every 15 minutes', timeZone: 'Europe/Vienna', secrets: [BREVO_SMTP_KEY], timeoutSeconds: 540 }, async () => {
  await schritt('Abos', () => fuehreAbosAus(db, { url: urlVon }), (abos) => {
    if (abos.angelegt || abos.gekuerzt || abos.ausgefallen || abos.beendet) logger.info('Abos', abos)
  })
  await schritt('Erinnerungen', () => erinnere(db), (n) => { if (n) logger.info('Erinnerungen verschickt', { anzahl: n }) })
  await schritt('Weiterleitungen', () => raeumeWeiterleitungenAuf(db), (n) => { if (n) logger.info('Weiterleitungen abgelaufen', { anzahl: n }) })
  const post = postausgang()
  if (post) {
    await schritt('E-Mails', () => wiederhole(db, post, MAIL_ABSENDER.value()), (mails) => {
      if (mails.gesendet || mails.aufgegeben || mails.ungueltig) logger.warn('E-Mails, zweiter Anlauf', mails)
    })
  }
  // Die Fristen stehen nur in src/shared/fristen.ts: Die Datenschutzerklärung nennt dieselben Zahlen, ein
  // Parameter hier könnte unbemerkt davon abweichen.
  await schritt('Löschfristen', () => raeumeAuf(db, new Date(), LOESCHFRISTEN), (geloescht) => { if (Object.values(geloescht).some(Boolean)) logger.info('Löschfristen', geloescht) })
})

export const aboAnsehen = onCall(async (anfrage) => {
  const ansicht = await sieheAbo(db, anfrage.data?.id, anfrage.data?.schluessel)
  if (!ansicht) throw new HttpsError('not-found', 'nicht-gefunden')
  return ansicht
})

/** Pausieren, fortsetzen, ändern oder kündigen – mit dem Schlüssel aus einer Abo-E-Mail. */
export const aboAendern = onCall(async (anfrage) => {
  const e = await aendereAbo(db, anfrage.data?.id, anfrage.data?.schluessel, anfrage.data?.aktion, { url: urlVon })
  if (!e.ok) throw new HttpsError(e.grund === 'nicht-gefunden' ? 'not-found' : 'failed-precondition', e.grund)
  return { ok: true }
})

/** Pausieren, fortsetzen oder kündigen durch die Bäckerei (angemeldet, Recht „bestellungen“). */
export const aboVerwalten = onCall(async (anfrage) => {
  if (!anfrage.auth) throw new HttpsError('unauthenticated', 'nicht-angemeldet')
  const e = await aendereAboAlsBaeckerei(db, anfrage.auth.uid, anfrage.data?.id, anfrage.data?.aktion, { url: urlVon })
  if (!e.ok) throw new HttpsError(e.grund === 'nicht-gefunden' ? 'not-found' : 'failed-precondition', e.grund)
  return { ok: true }
})

const TEAM_CODES: Record<string, FunctionsErrorCode> = {
  'nicht-erlaubt': 'permission-denied',
  'eingabe-ungueltig': 'invalid-argument',
  'zu-viele-einladungen': 'resource-exhausted',
  'schon-im-team': 'already-exists',
  'einladung-ungueltig': 'failed-precondition',
  'falsche-email': 'permission-denied',
  'email-nicht-bestaetigt': 'failed-precondition',
  'letzte-inhaberin': 'failed-precondition',
  'bestaetigung-falsch': 'invalid-argument',
  'nicht-gefunden': 'not-found',
  'adresse-ungueltig': 'invalid-argument',
  'adresse-reserviert': 'invalid-argument',
  'adresse-vergeben': 'already-exists',
  'gleiche-adresse': 'invalid-argument',
  'zu-oft': 'resource-exhausted',
  'noch-offen': 'failed-precondition',
}

/** Wer ruft auf, aus dem geprüften Token. Ohne Anmeldung gibt es für das Team nichts. */
function anruferAus(auth: { uid: string; token: { email?: string; email_verified?: boolean } } | undefined): Anrufer {
  if (!auth) throw new HttpsError('unauthenticated', 'nicht-angemeldet')
  return { uid: auth.uid, email: String(auth.token.email ?? ''), bestaetigt: auth.token.email_verified === true }
}

function teamAntwort<E extends TeamErgebnis | { ok: true } | { ok: false; grund: string }>(e: E) {
  if (!e.ok) {
    const grund = (e as { grund: string }).grund
    throw new HttpsError(TEAM_CODES[grund] ?? 'invalid-argument', grund)
  }
  return e
}

export const einladen = onCall(async (a) => {
  const anrufer = anruferAus(a.auth)
  // Jede Einladung ist eine E-Mail an eine frei gewählte Adresse: je Konto und Tag begrenzt.
  // Gezählt wird je Konto, nicht je Bäckerei – sonst könnte ein fremdes Konto das Kontingent
  // einer Bäckerei aufbrauchen, ohne dort etwas zu dürfen.
  if (!(await drossle(db, GRENZEN.einladenJeKonto, anrufer.uid))) throw new HttpsError('resource-exhausted', 'zu-viele-einladungen')
  return teamAntwort(await ladeEin(db, anrufer, a.data, { url: urlVon }))
})

/** Vor dem Anmelden: für welche Bäckerei und welche E-Mail die Einladung gilt. */
export const einladungAnsehen = onCall(async (a) => {
  const e = await sieheEinladung(db, a.data?.schluessel)
  if (!e) throw new HttpsError('not-found', 'einladung-ungueltig')
  return e
})

export const einladungAnnehmen = onCall(async (a) => teamAntwort(await nimmAn(db, anruferAus(a.auth), a.data?.schluessel)))
export const mitgliedAendern = onCall(async (a) => teamAntwort(await aendereMitglied(db, anruferAus(a.auth), a.data)))
export const mitgliedEntfernen = onCall(async (a) => teamAntwort(await entferneMitglied(db, anruferAus(a.auth), a.data)))
export const einladungZurueckziehen = onCall(async (a) => teamAntwort(await zieheEinladungZurueck(db, anruferAus(a.auth), a.data)))

/** Neue Adresse (nur Inhaber:innen); die alte leitet zwölf Monate weiter. */
export const adresseAendern = onCall(async (a) => teamAntwort(await aendereAdresse(db, anruferAus(a.auth), a.data)))

/** Storage für `fotos.ts`: der Standard-Bucket des Projekts (im Emulator der Storage-Emulator). */
const ablage: Ablage = {
  async lade(pfad) {
    const datei = getStorage().bucket().file(pfad)
    const [da] = await datei.exists()
    if (!da) return null
    const [[daten], [meta]] = await Promise.all([datei.download(), datei.getMetadata()])
    return { daten, typ: String(meta.contentType ?? 'application/octet-stream') }
  },
  async liste(ordner) {
    const [dateien] = await getStorage().bucket().getFiles({ prefix: `${ordner}/` })
    return dateien.map((d) => ({
      pfad: d.name,
      id: String(d.metadata.metadata?.id ?? `${d.name}-${d.metadata.generation}`),
      angelegt: Date.parse(String(d.metadata.timeCreated)),
    }))
  },
  async speichere(pfad, daten, id) {
    try {
      // ifGenerationMatch 0: nur anlegen, nie ein Foto auf einem belegten Platz ersetzen.
      await getStorage().bucket().file(pfad).save(daten, {
        resumable: false, contentType: 'image/jpeg', metadata: { metadata: { id } }, preconditionOpts: { ifGenerationMatch: 0 },
      })
      return true
    } catch (fehler) {
      if ((fehler as { code?: unknown }).code === 412) return false
      throw fehler
    }
  },
  async loesche(pfad) {
    await getStorage().bucket().file(pfad).delete({ ignoreNotFound: true })
  },
}

const BILD_CODES: Record<BildFehler, FunctionsErrorCode> = {
  ungueltig: 'invalid-argument', 'kein-mitglied': 'permission-denied', 'nicht-gefunden': 'not-found',
  'kein-jpeg': 'invalid-argument', 'zu-gross': 'invalid-argument', voll: 'resource-exhausted',
}
function bildAntwort<T>(e: { ok: true } & T | { ok: false; grund: BildFehler }) {
  if (!e.ok) throw new HttpsError(BILD_CODES[e.grund], e.grund)
  return e
}

/** Die Fotos des Teams für die Beiträge (ohne Inhalt). Nur für Mitglieder der Bäckerei. */
export const fotosAuflisten = onCall(async (a) => bildAntwort(await listeFotos(db, ablage, anruferAus(a.auth), a.data)))
/** Ein Foto oder das Logo als Daten fürs Canvas – ohne CORS-Freigabe am Bucket. Nur für Mitglieder. */
// Ein Foto bis 2 MB liegt als Puffer, Base64 und JSON drei- bis viermal im Speicher: mehr Speicher und weniger
// gleichzeitige Anfragen je Instanz als der Rest.
export const bildLaden = onCall({ memory: '512MiB', concurrency: 8 }, async (a) => bildAntwort(await ladeBild(db, ablage, anruferAus(a.auth), a.data)))
/** Ein Foto hochladen (JPEG, schon im Browser verkleinert). Nur für Mitglieder; der Platz wird hier gewählt. */
export const fotoHochladen = onCall(async (a) => bildAntwort(await speichereFoto(db, ablage, anruferAus(a.auth), a.data)))
/** Ein Foto der eigenen Bäckerei löschen. */
export const fotoLoeschen = onCall(async (a) => bildAntwort(await loescheFoto(db, ablage, anruferAus(a.auth), a.data)))

/**
 * Eine Bäckerei mit allem, was dazugehört, löschen (loeschen.ts). Nur Inhaber:innen, mit der Adresse
 * als Bestätigung. Kann bei großen Bäckereien dauern; ein zweiter Aufruf setzt fort, wo der erste stand.
 */
export const baeckereiLoeschen = onCall({ timeoutSeconds: 540 }, async (a) =>
  teamAntwort(await loescheBaeckerei(db, ablage, anruferAus(a.auth), a.data)))

/** Auskunft (Art. 15): alles zu einer E-Mail-Adresse in der eigenen Bäckerei, mit dem Recht „bestellungen“. */
export const kundendatenAnsehen = onCall(async (a) => teamAntwort(await kundendatenAuskunft(db, anruferAus(a.auth), a.data)))

/** Löschung (Art. 17): leert Name, E-Mail, Telefon, Adresse und Hinweis, sobald nichts mehr offen ist. */
export const kundendatenLoeschen = onCall(async (a) => teamAntwort(await loescheKundendaten(db, anruferAus(a.auth), a.data)))

/**
 * Das eigene Konto löschen: zuerst die Mitgliedschaften und den Eintrag in `konten/`, dann das Konto in
 * Authentication. In dieser Reihenfolge, damit kein Konto verschwindet, das noch irgendwo Mitglied ist.
 */
export const kontoLoeschen = onCall(async (a) => {
  const anrufer = anruferAus(a.auth)
  teamAntwort(await loescheKonto(db, anrufer))
  await getAuth().deleteUser(anrufer.uid)
  return { ok: true }
})
