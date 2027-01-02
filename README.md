# Semmelpost

**Frühstück vom Bäcker, direkt an die Haustür.** Semmelpost ist eine kostenlose Bestellseite für Bäckereien
mit Hauszustellung: Jede Bäckerei bekommt ihre eigene Adresse (`kornblume.semmelpost.at`), ihre Kundschaft
bestellt ohne Konto bis zum Bestellschluss am Vorabend und bezahlt an der Tür.

- Konzept und Entscheidungen: [docs/KONZEPT.md](docs/KONZEPT.md)
- Umsetzungsplan und Stand: [docs/PLAN-SAAS.md](docs/PLAN-SAAS.md) – **Phase 0 bis 6 sind fertig**:
  Bäckereien registrieren sich, pflegen Sortiment und Lieferung, ihre Kundschaft bestellt ohne Konto –
  auch als Abo –, ändert, storniert oder pausiert per Link und wird am Vorabend erinnert; die Bäckerei
  bekommt E-Mails zu Bestellungen und hat Bestellliste, Produktion, Tour, Packzettel, Lieferscheine, CSV-Export, Abos, Auswertung,
  ein Team mit Rollen und Rechten, Firmenkundschaft mit eigener Preisliste, eigenem Gebäck und Dauerbestellung unter `/b2b` (auf Rechnung, mit Monatsaufstellung), Logo und Farbe sowie Vorlagen für Flyer und Social-Media-Beiträge.
- Hinweise für Coding-Agents: [AGENTS.md](AGENTS.md)

## Loslegen

```bash
npm install
npm run dev            # Startseite und Demo-Bäckerei (/demo), ohne Firebase
npm run dev:local      # Emulatoren (Auth, Firestore, Functions, Storage) + Demo-Daten + Dev-Server (braucht Java ab 25)
npm test               # Logik, Adressen, Übersetzungen
npm run test:emulator  # firestore.rules und Function-Logik gegen den Emulator (braucht Java ab 25)
npm run build          # Typecheck, Build, PWA, Vorrendern der Startseite
npm --prefix functions run build   # Cloud Functions prüfen und bündeln
```

Mit `npm run dev:local` ist die Emulator-Bäckerei unter **http://kornblume.localhost:5173** erreichbar
(oder http://localhost:5173/b/kornblume), ihre Verwaltung unter `/verwaltung` mit
`backstube@kornblume.test` / `kornblume123`. Eine neue Bäckerei legst du unter http://localhost:5173/registrieren an;
den Bestätigungslink findest du in der Emulator-Oberfläche (http://localhost:4000, Authentication) oder im Terminal.
„Mit Google anmelden“ öffnet im Emulator ein Testfenster, in dem du ein erfundenes Google-Konto anlegst.

## Adressen

| Adresse | Seite |
|---|---|
| `semmelpost.at/` | Startseite der Plattform (vorgerendert) |
| `semmelpost.at/registrieren` | Konto anlegen, E-Mail bestätigen, Bäckerei mit Adresse anlegen |
| `semmelpost.at/anmelden` | führt zur Verwaltung unter der eigenen Adresse |
| `semmelpost.at/demo` | Demo-Bäckerei ohne Firebase, mit Zeitmaschine |
| `semmelpost.at/datenschutz`, `/nutzungsbedingungen`, `/auftragsverarbeitung` | Rechtstexte der Plattform |
| `<slug>.semmelpost.at/` | Frühstückszettel der Bäckerei |
| `<slug>.semmelpost.at/bestellung/<id>?k=…` | Bestellung ansehen, ändern, stornieren (Link aus der Bestätigungs-E-Mail) |
| `<slug>.semmelpost.at/abo/<id>?k=…` | Abo ansehen, pausieren, fortsetzen, ändern, kündigen (Link aus jeder Abo-E-Mail) |
| `<slug>.semmelpost.at/verwaltung` | Anmeldung, Übersicht, Benachrichtigungen und Stammdaten der Bäckerei |
| `<slug>.semmelpost.at/verwaltung/abos` | laufende und pausierte Abos mit Summen pro Wochentag |
| `<slug>.semmelpost.at/verwaltung/bestellungen` | Bestellungen pro Liefertag: Liste, Produktion, Touren mit Ladeliste, Packzettel, Lieferscheine für Firmen, Drucken, CSV |
| `<slug>.semmelpost.at/verwaltung/fahrt` | Fahransicht fürs Handy: ein Halt nach dem anderen mit Navigation, Anruf und „Geliefert“ |
| `<slug>.semmelpost.at/verwaltung/auswertung` | Bestellungen, Umsatz und Auslastung über Wochen |
| `<slug>.semmelpost.at/verwaltung/sortiment` | Sortiment |
| `<slug>.semmelpost.at/verwaltung/lieferung` | Liefertage, Bestellschluss, Lieferfenster, Gebiet, Gebühren |
| `<slug>.semmelpost.at/verwaltung/auftritt` | Logo und Akzentfarbe |
| `<slug>.semmelpost.at/verwaltung/werbung` | Flyer, Aushang und Social-Media-Beiträge mit eigenen Fotos |
| `<slug>.semmelpost.at/verwaltung/team` | Mitglieder, Rollen und Rechte, Einladungen (nur Inhaber:innen) |
| `<slug>.semmelpost.at/einladung?k=…` | Einladung ins Team annehmen (Link aus der E-Mail) |
| `<slug>.semmelpost.at/impressum` | Impressum der Bäckerei |
| `<slug>.semmelpost.at/datenschutz` | Datenschutzerklärung für die Kundschaft der Bäckerei |
| `…/b/<slug>/…` | dasselbe ohne Subdomain (lokal, Vercel-Vorschauen) |

Inhaber:innen können die Adresse in der Verwaltung ändern (höchstens dreimal in zwölf Monaten). Die alte
Adresse leitet danach zwölf Monate lang mit Pfad und Schlüssel weiter und bleibt so lange für andere belegt;
die regelmäßige Function gibt sie danach frei.

Die Hauptdomain kommt aus `VITE_HAUPTDOMAIN` (Standard `semmelpost.at`). Für Subdomains braucht Vercel eine
Wildcard-Domain `*.semmelpost.at` – das geht nur mit den Vercel-Nameservern.

## E-Mails (Brevo über eine eigene Function)

Bestätigungen, Änderungen, Stornos, Erinnerungen am Vorabend und Nachrichten an die Bäckerei schreiben die
Functions als Dokument in die Collection `mail/` (`functions/src/mail.ts`). Verschickt werden sie von der Function
`mailVersenden` (`functions/src/versand.ts`) über den SMTP-Dienst **Brevo**. Die Firebase-Erweiterung „Trigger
Email“ wird nicht benutzt: Google schaltet Extensions am 31. März 2027 ab.

1. Bei Brevo die Absenderdomain bestätigen (SPF/DKIM/DMARC) und unter *SMTP & API* einen SMTP-Schlüssel erzeugen.
2. Den Schlüssel als Secret setzen (er landet im Secret Manager, nicht im Repository):
   `firebase functions:secrets:set BREVO_SMTP_KEY`
3. In `functions/.env.<projekt-id>` den Login eintragen (kein Geheimnis, steht bei Brevo unter *SMTP*):
   `BREVO_SMTP_LOGIN=xxxx@smtp-brevo.com`. Optional `MAIL_ABSENDER` (Standard `Semmelpost <bestellung@semmelpost.at>`).
4. `npm run deploy:backend` (baut die Functions und deployt sie zusammen mit den Firestore- und Storage-Regeln, siehe
   [Deployen](#deployen)).
5. Die Functions-Variable `BAECKEREI_URL` steht standardmäßig auf `https://{slug}.semmelpost.at`
   (Links in den E-Mails). Nur bei einer anderen Domain in `functions/.env.<projekt-id>` überschreiben.

Ein Dokument in `mail/` bekommt das Feld `delivery` (`PROCESSING`, `SUCCESS`, `RETRY`, `ERROR`). Schlägt der Versand fehl,
versucht es die regelmäßige Function alle 15 Minuten erneut, höchstens fünfmal. Fehler stehen im Dokument und im
Log der Function (Alarm darauf einrichten).

Lokal ist kein Schlüssel nötig: Im Emulator bleiben die E-Mails unverschickt in der Emulator-Oberfläche unter Firestore → `mail`.

## Logos und Fotos (Firebase Storage)

Logos liegen in Firebase Storage unter `logos/{baeckereiId}/…` (`storage.rules`): öffentlich lesbar, schreiben
nur Mitglieder mit dem Recht „Auftritt“, höchstens 1 MB, nur WebP, PNG oder JPEG. Der Browser verkleinert das
Bild vorher auf 512 px und erzeugt daraus das App-Symbol (512 × 512 PNG) für das Manifest der Bäckerei
(`api/manifest.ts`, eine Vercel Function; sie braucht dieselben `VITE_FIREBASE_*`-Variablen wie der Build).
Ins Bäckerei-Dokument kommen nur die Pfade; die öffentliche URL baut die Spiegel-Function
aus dem Bucket. Den Bucket nennt `VITE_FIREBASE_STORAGE_BUCKET`.

**Fotos des Teams** für die Social-Media-Beiträge liegen unter `fotos/{baeckereiId}/0.jpg … 23.jpg` (höchstens 24,
je höchstens 2 MB, Grenzen in `src/shared/bilder.ts`). Sie sind nicht öffentlich: Auflisten, Lesen, Hochladen und
Löschen gehen nur über die Functions in `functions/src/fotos.ts`, der Browser greift nie direkt zu.

**Warum zwei Wege:** Logos sind öffentlich – Zettel, Manifest und E-Mails laden sie über eine feste URL, also müssen sie
ohnehin direkt aus Storage lesbar sein, und die Regeln für zwei feste Plätze sind kurz. Fotos sind privat und waren
direkt hochgeladen fehleranfällig (Bucket-Name, Regeln, App Check, jede Panne sah gleich aus); über eine Function prüft
der Server Mitgliedschaft, Format und Größe an einer Stelle und wählt den freien Platz.

Die Storage-Regeln lesen mit `firestore.get` das Bäckerei-Dokument. In einem echten Projekt braucht das beim
ersten Deploy die Zustimmung, dass Storage auf Firestore zugreifen darf (die Firebase-CLI fragt danach).

## Deployen

Firestore-Regeln, Storage-Regeln und Functions gehen mit `npm run deploy:backend` ins Projekt `produktion` (`.firebaserc`). Das Skript
prüft zuerst mit `scripts/vor-deploy.mjs` die Konfiguration des Zielprojekts (`functions/.env.<projekt-id>`): Ohne
`BREVO_SMTP_LOGIN` ginge keine E-Mail hinaus, und `APP_CHECK_PFLICHT=false` würde den Schutz vor Bestell-Skripten
abschalten – in beiden Fällen bricht es ab. Danach baut es `functions/lib/` und ruft `firebase deploy` auf. `lib/` steht nicht im Repository, und Firebase lädt genau
diesen Ordner hoch: Ohne frisches Build ginge still der alte Stand in Produktion.

Einen `predeploy`-Hook in `firebase.json` gibt es bewusst nicht. Die Firebase-CLI startet ihn über `cross-env-shell`,
und das scheitert auf manchen Rechnern mit `/bin/sh: 0: Illegal option --`, obwohl dasselbe Build direkt mit npm läuft.
Wer `firebase deploy` von Hand aufruft, baut vorher mit `npm --prefix functions run build`.

## Geplante Arbeit

Die Function `regelmaessig` läuft alle 15 Minuten (Wiener Zeit, braucht Cloud Scheduler): Sie legt Bestellungen
aus Abos an, sobald deren Liefertag bestellbar ist, und verschickt die Erinnerungen am Vorabend. Im Emulator
läuft sie nicht von selbst; ihre Logik (`fuehreAbosAus`, `erinnere`) ist in `tests/emulator/` getestet.

## Sicherheit und Missbrauch

- **Berechtigungen** stehen in `firestore.rules` und `storage.rules`, getestet in `tests/emulator/`.
- **Drossel** (`functions/src/drossel.ts`): höchstens 20 Bestellungen je IP-Adresse und Stunde (bei IPv6 je
  /64-Netz, sonst hätte ein Anschluss Milliarden Adressen), 30 Einladungs-E-Mails je Konto und Tag, 60
  eingetragene Bestellungen mit E-Mail und 60 Stornos je Konto und Tag. Dazu höchstens drei offene Bestellungen
  je E-Mail-Adresse, Bäckerei und Liefertag – so lässt sich keine fremde Adresse mit Bestätigungen fluten. Gespeichert
  wird nur ein HMAC mit geheimem Salz (`intern/drossel`) in `drossel/`; die TTL-Richtlinie auf `drossel.ablauf` steht in
  `firestore.indexes.json` und kommt mit `deploy:backend`. Firestore löscht abgelaufene Einträge innerhalb etwa eines Tages.
- **App Check** gegen Bestell-Skripte: in der Firebase-Konsole reCAPTCHA Enterprise einrichten und
  `VITE_RECAPTCHA_ENTERPRISE_KEY` setzen. Die Functions verlangen App Check standardmäßig (`APP_CHECK_PFLICHT`
  ist `true`); nur die Emulatoren schalten es in `functions/.env.demo-semmelpost` ab. App Check nur für die
  Functions erzwingen, nicht für Firestore: Das Manifest (`api/manifest.ts`) liest Firestore ohne App Check.
- **Abos vom Zettel** starten erst, wenn jemand den Link in der E-Mail anklickt (Double-Opt-In). Den Schlüssel
  dafür bekommt nur die E-Mail, nicht der Browser. Unbestätigte Abos verfallen nach sieben Tagen.
- **Brevo:** Öffnungs- und Klick-Tracking im Brevo-Konto ausschalten (*Transactional → Settings → Tracking*).
  Sonst schreibt Brevo Links in den E-Mails um und misst Öffnungen – das steht nicht in der Datenschutzerklärung,
  und umgeschriebene Links tragen die Schlüssel für Bestellung und Abo über einen fremden Server.
- **Bestellen ist wiederholbar:** Der Zettel schickt einen zufälligen Schlüssel je Absenden mit (`anfrage`). Kommt
  dieselbe Anfrage nach einem Funkloch noch einmal, meldet der Server die erste Bestellung statt eine zweite anzulegen.
- **Logos** liegen auf zwei festen Plätzen je Bäckerei (`logos/<id>/logo-a…`, `logo-b…`, siehe `storage.rules`).
  Beliebige Namen würden beliebig viele öffentliche Dateien erlauben. Der Spiegel liest höchstens 60 Produkte.
- **Bewusst offen: Belegung ist öffentlich lesbar** (`belegung/`), auch wenn eine Bäckerei „Plätze zeigen“
  ausgeschaltet hat. Der Zettel braucht die Restmengen, und weil das Kontingent auf dem Zettel steht, ließe sich
  die verkaufte Stückzahl ohnehin daraus ablesen. Verborgen bliebe nur die Zahl der Bestellungen je Tag; dafür
  bräuchte es ein eigenes, von einer Function gespiegeltes Dokument.
- **Content-Security-Policy:** `scripts/prerender.mjs` schreibt sie als `<meta>` in `dist/index.html`
  (mit dem Hash des Inline-Skripts, `scripts/csp.mjs`); `frame-ancestors` und HSTS kommen aus `vercel.json`.
  Wer neue externe Dienste einbindet, muss sie in `scripts/csp.mjs` eintragen.
- **Vor dem Start** in der Firebase-Konsole: Schutz vor E-Mail-Aufzählung (Authentication → Einstellungen)
  einschalten, eine Passwort-Richtlinie setzen und ein Budget mit Warnung anlegen.

## Aufbau

```
src/
  shared/      Typen, Liefertage, Preise, Adress-Regeln – ohne React und Firebase (auch für Functions)
  lib/         Browser-Helfer: welche Seite (ziel.ts), Formate, Lieferdaten
  i18n/        i18next; Texte in src/locales/{de,en}/
  services/    alle Firestore-Zugriffe
  config/      Firebase (lazy, Emulator per VITE_USE_EMULATOR): Firestore Lite, Auth, Functions, Storage
  shop/        der Frühstückszettel
  seiten/      Startseite, Router für Plattform und Bäckerei
  components/  Bausteine für alle Seiten (Seitenblatt, Fehler, Zahl, Diagramme …)
  konto/       Registrierung, Anmeldung
  verwaltung/  Verwaltung der Bäckerei
  demo/        Demo-Bäckerei
functions/     Cloud Functions (TypeScript, mit esbuild samt src/shared gebündelt)
firestore.rules, tests/emulator/   Berechtigungen, Function-Logik und ihre Tests
scripts/       dev:local, Seed für den Emulator, Vorrendern, Schriften zuschneiden
```

### Ladezeit & PWA

- **Vorgerendert:** `npm run build` rendert die Startseite zu HTML (`src/entry-server.tsx`, `scripts/prerender.mjs`).
  Auf der Adresse einer Bäckerei blendet ein kleines Skript in `index.html` sie aus und zeigt bis zum Start einen leeren Zettel.
- **Schriften** liegen zugeschnitten in `src/fonts` (Newsreader und Shantell Sans, nur Latein + deutsche Zeichen).
  Neu erzeugen mit `scripts/schriften-zuschneiden.sh`.
- **Firebase** lädt nur auf Bäckerei-Seiten: Der Zettel liest mit Firestore Lite, das Functions-SDK kommt nachgeladen
  dazu (Bestellen, Restmengen); Auth und Storage kommen nur mit der Verwaltung. Motion wird schlank geladen (`LazyMotion`).
- **Zettel:** Das Skript in `index.html` baut auf Bäckerei-Adressen schon die Verbindung zu Firestore auf, und
  `main.tsx` fragt die Seite der Bäckerei an, während der Zettel noch lädt.
- **Texte:** Konto und Verwaltung (gut die Hälfte aller Texte) kommen erst mit ihren Seiten (`mitTexten` in
  `src/i18n/index.ts`); Kund:innen laden sie nie.
- **PWA:** installierbar, offline nutzbar, mit Install- und Offline-Hinweis.

## Lizenz

Copyright (C) 2026 Johannes Gnadlinger

Semmelpost ist freie Software unter der GNU Affero General Public License, Version 3
oder (nach Wahl) jeder späteren Version (`AGPL-3.0-or-later`), siehe
[LICENSE](LICENSE). Jede:r darf sie nutzen, untersuchen, ändern und weitergeben,
auch geschäftlich. Wer eine geänderte Version weitergibt oder andere sie über ein
Netzwerk nutzen lässt, muss ihnen deren Quellcode unter derselben Lizenz anbieten.

Die Dateien in `public/adressen/` stammen aus dem Österreichischen Adressregister des BEV (Creative Commons
Namensnennung 4.0) und stehen nicht unter der AGPL; Quelle und Stichtag in
[public/adressen/LIZENZ.txt](public/adressen/LIZENZ.txt). Aktualisieren: `npm run adressregister`.
