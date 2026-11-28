# Semmelpost

**Frühstück vom Bäcker, direkt an die Haustür.** Semmelpost ist eine kostenlose Bestellseite für Bäckereien
mit Hauszustellung: Jede Bäckerei bekommt ihre eigene Adresse (`kornblume.semmelpost.at`), ihre Kundschaft
bestellt ohne Konto bis zum Bestellschluss am Vorabend und bezahlt an der Tür.

- Konzept und Entscheidungen: [docs/KONZEPT.md](docs/KONZEPT.md)
- Umsetzungsplan und Stand: [docs/PLAN-SAAS.md](docs/PLAN-SAAS.md) – **Phase 0 bis 5 sind fertig**:
  Bäckereien registrieren sich, pflegen Sortiment und Lieferung, ihre Kundschaft bestellt ohne Konto –
  auch als Abo –, ändert, storniert oder pausiert per Link und wird am Vorabend erinnert; die Bäckerei
  bekommt E-Mails zu Bestellungen und hat Bestellliste, Tour, Backliste, Packzettel, CSV-Export und Abos.
- Hinweise für Coding-Agents: [AGENTS.md](AGENTS.md)

## Loslegen

```bash
npm install
npm run dev            # Startseite und Demo-Bäckerei (/demo), ohne Firebase
npm run dev:local      # Emulatoren (Auth, Firestore, Functions) + Demo-Daten + Dev-Server (braucht Java)
npm test               # Logik, Adressen, Übersetzungen
npm run test:emulator  # firestore.rules und Function-Logik gegen den Emulator (braucht Java)
npm run build          # Typecheck, Build, PWA, Vorrendern der Startseite
npm --prefix functions run build   # Cloud Functions prüfen und bündeln
```

Mit `npm run dev:local` ist die Emulator-Bäckerei unter **http://kornblume.localhost:5173** erreichbar
(oder http://localhost:5173/b/kornblume), ihre Verwaltung unter `/verwaltung` mit
`backstube@kornblume.test` / `kornblume123`. Eine neue Bäckerei legst du unter http://localhost:5173/registrieren an;
den Bestätigungslink findest du in der Emulator-Oberfläche (http://localhost:4000, Authentication) oder im Terminal.

## Adressen

| Adresse | Seite |
|---|---|
| `semmelpost.at/` | Startseite der Plattform (vorgerendert) |
| `semmelpost.at/registrieren` | Konto anlegen, E-Mail bestätigen, Bäckerei mit Adresse anlegen |
| `semmelpost.at/anmelden` | führt zur Verwaltung unter der eigenen Adresse |
| `semmelpost.at/demo` | Demo-Bäckerei ohne Firebase, mit Zeitmaschine |
| `<slug>.semmelpost.at/` | Frühstückszettel der Bäckerei |
| `<slug>.semmelpost.at/bestellung/<id>?k=…` | Bestellung ansehen, ändern, stornieren (Link aus der Bestätigungs-E-Mail) |
| `<slug>.semmelpost.at/abo/<id>?k=…` | Abo ansehen, pausieren, fortsetzen, ändern, kündigen (Link aus jeder Abo-E-Mail) |
| `<slug>.semmelpost.at/verwaltung` | Anmeldung, Übersicht, Benachrichtigungen und Stammdaten der Bäckerei |
| `<slug>.semmelpost.at/verwaltung/abos` | laufende und pausierte Abos mit Summen pro Wochentag |
| `<slug>.semmelpost.at/verwaltung/bestellungen` | Bestellungen pro Liefertag: Liste, Tour, Backliste, Packzettel, Drucken, CSV |
| `<slug>.semmelpost.at/verwaltung/sortiment` | Sortiment |
| `<slug>.semmelpost.at/verwaltung/lieferung` | Liefertage, Bestellschluss, Lieferfenster, Gebiet, Gebühren |
| `<slug>.semmelpost.at/verwaltung/auftritt` | Logo und Akzentfarbe |
| `<slug>.semmelpost.at/verwaltung/team` | Mitglieder, Rollen und Rechte, Einladungen (nur Inhaber:innen) |
| `<slug>.semmelpost.at/einladung?k=…` | Einladung ins Team annehmen (Link aus der E-Mail) |
| `<slug>.semmelpost.at/impressum` | Impressum der Bäckerei |
| `…/b/<slug>/…` | dasselbe ohne Subdomain (lokal, Vercel-Vorschauen) |

Inhaber:innen können die Adresse in der Verwaltung ändern (höchstens dreimal in zwölf Monaten). Die alte
Adresse leitet danach zwölf Monate lang mit Pfad und Schlüssel weiter und bleibt so lange für andere belegt;
die regelmäßige Function gibt sie danach frei.

Die Hauptdomain kommt aus `VITE_HAUPTDOMAIN` (Standard `semmelpost.at`). Für Subdomains braucht Vercel eine
Wildcard-Domain `*.semmelpost.at` – das geht nur mit den Vercel-Nameservern.

## E-Mails (Firebase „Trigger Email“)

Bestätigungen, Änderungen, Stornos, Erinnerungen am Vorabend und Nachrichten an die Bäckerei schreiben die
Functions als Dokument in die Collection `mail/`
(`functions/src/mail.ts`). Verschickt werden sie von der offiziellen Firebase-Erweiterung
**Trigger Email from Firestore** (`firebase/firestore-send-email`):

1. Einen SMTP-Dienst wählen (z. B. Brevo, Postmark, Mailgun) und die Absenderdomain dort bestätigen (SPF/DKIM).
2. `firebase ext:install firebase/firestore-send-email` (oder in der Firebase-Konsole unter *Extensions*):
   - *Email documents collection*: `mail`
   - *SMTP connection URI* bzw. Passwort: aus dem SMTP-Dienst (das Passwort landet im Secret Manager)
   - *Default FROM address*: z. B. `Semmelpost <bestellung@semmelpost.at>`
3. Die Functions-Variable `BAECKEREI_URL` steht standardmäßig auf `https://{slug}.semmelpost.at`
   (Links in den E-Mails). Nur bei einer anderen Domain in `functions/.env.<projekt-id>` überschreiben.

Lokal ist die Erweiterung nicht nötig: Die E-Mails liegen in der Emulator-Oberfläche unter Firestore → `mail`.

## Logos (Firebase Storage)

Logos liegen in Firebase Storage unter `logos/{baeckereiId}/…` (`storage.rules`): öffentlich lesbar, schreiben
nur Mitglieder mit dem Recht „Auftritt“, höchstens 1 MB, nur WebP, PNG oder JPEG. Der Browser verkleinert das
Bild vorher auf 512 px und erzeugt daraus das App-Symbol (512 × 512 PNG) für das Manifest der Bäckerei
(`api/manifest.ts`, eine Vercel Function; sie braucht dieselben `VITE_FIREBASE_*`-Variablen wie der Build).
Ins Bäckerei-Dokument kommen nur die Pfade; die öffentliche URL baut die Spiegel-Function
aus dem Bucket. Den Bucket nennt `VITE_FIREBASE_STORAGE_BUCKET`.

Die Storage-Regeln lesen mit `firestore.get` das Bäckerei-Dokument. In einem echten Projekt braucht das beim
ersten Deploy die Zustimmung, dass Storage auf Firestore zugreifen darf (die Firebase-CLI fragt danach).

## Geplante Arbeit

Die Function `regelmaessig` läuft alle 15 Minuten (Wiener Zeit, braucht Cloud Scheduler): Sie legt Bestellungen
aus Abos an, sobald deren Liefertag bestellbar ist, und verschickt die Erinnerungen am Vorabend. Im Emulator
läuft sie nicht von selbst; ihre Logik (`fuehreAbosAus`, `erinnere`) ist in `tests/emulator/` getestet.

## Sicherheit und Missbrauch

- **Berechtigungen** stehen in `firestore.rules` und `storage.rules`, getestet in `tests/emulator/`.
- **Drossel** (`functions/src/drossel.ts`): höchstens 20 Bestellungen je IP-Adresse und Stunde, 30
  Einladungs-E-Mails je Konto und Tag. Gespeichert wird nur ein Hash in `drossel/`; die Dokumente tragen
  `ablauf` – dafür eine **TTL-Richtlinie** auf `drossel.ablauf` anlegen (Firestore → TTL), sonst bleiben sie liegen.
- **App Check** gegen Bestell-Skripte: in der Firebase-Konsole reCAPTCHA Enterprise einrichten,
  `VITE_RECAPTCHA_ENTERPRISE_KEY` setzen und danach in `functions/.env.<projekt-id>` `APP_CHECK_PFLICHT=true`.
  App Check nur für die Functions erzwingen, nicht für Firestore: Das Manifest (`api/manifest.ts`) liest
  Firestore ohne App Check.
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
  config/      Firebase (lazy, Emulator per VITE_USE_EMULATOR): Firestore Lite, Auth, Functions
  shop/        der Frühstückszettel
  seiten/      Startseite, Router für Plattform und Bäckerei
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
- **Firebase** lädt nur auf Bäckerei-Seiten, und dort nur Firestore Lite. Motion wird schlank geladen (`LazyMotion`).
- **Zettel:** Das Skript in `index.html` baut auf Bäckerei-Adressen schon die Verbindung zu Firestore auf, und
  `main.tsx` fragt die Seite der Bäckerei an, während der Zettel noch lädt.
- **Texte:** Konto und Verwaltung (gut die Hälfte aller Texte) kommen erst mit ihren Seiten (`mitTexten` in
  `src/i18n/index.ts`); Kund:innen laden sie nie.
- **PWA:** installierbar, offline nutzbar, mit Install- und Offline-Hinweis.
