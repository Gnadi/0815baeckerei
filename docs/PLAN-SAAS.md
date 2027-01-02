# Plan: Vom Radlbäckerin-Mockup zur Semmelpost

> Stand: Dezember 2026. Was und warum: [KONZEPT.md](KONZEPT.md). Vorbild für Architektur und Regeln war
> **0815memories (Kaydo)**. **Phase 0 bis 6 sind umgesetzt.** Offen ist die Vorbereitung des Starts (Abschnitt 6 und
> [NAECHSTE-SCHRITTE.md](NAECHSTE-SCHRITTE.md)).

## 1. Ziel

- `semmelpost.at` → Startseite, `/registrieren` (Konto → E-Mail bestätigen → Bäckerei), `/anmelden` (führt zur Adresse der eigenen Bäckerei)
- `kornblume.semmelpost.at` → der **Frühstückszettel** dieser Bäckerei für ihre Kundschaft
- `kornblume.semmelpost.at/verwaltung` → die **Verwaltung** (Firebase Authentication, nur für die Bäckerei)
- Ersatzwege ohne Wildcard-Subdomain (lokal, Vercel-Vorschauen): `/b/kornblume`, `/b/kornblume/verwaltung`
- `/demo` → Demo-Bäckerei ohne Firebase, mit „Zeitmaschine“ für die Phasen eines Liefertags

## 2. Entscheidungen

Siehe [KONZEPT.md](KONZEPT.md#entscheidungen): Name Semmelpost, Konto nur für Bäckereien (Abo per Link),
Zahlung nur an der Tür (bar, Karte optional), kostenlos, Deutsch und Englisch.

## 3. Architektur (wie Kaydo)

```
Browser (React + Vite + TS, PWA, i18next de/en)
 ├── Firebase Auth ───── nur Bäckereien: E-Mail/Passwort oder Google, bestätigte Adresse Pflicht
 ├── Firestore ──────── alle Daten; firestore.rules entscheiden jeden Zugriff
 ├── Storage ────────── Logos (direkt, storage.rules) und Fotos des Teams (nur über Functions)
 ├── Cloud Functions ── Anlegen, Spiegel, Bestellen, Abos, Team, Fotos, E-Mails, Löschen, geplante Arbeit
 │   (v2, europe-west3, functions/, mit esbuild gebündelt)
 └── Vercel ─────────── Wildcard-Domain *.semmelpost.at, Startseite vorgerendert
```

Übernommen aus Kaydo:
- **Adress-Registry** `subdomains/{slug}` → `{ baeckereiId }`, nur per Function geschrieben (Transaktion,
  eindeutig, reservierte Namen gesperrt). Regeln für den Slug: `src/shared/subdomain.ts`.
- **Subdomain-Erkennung** `src/lib/ziel.ts` mit Fallback `/b/<slug>`; `*.localhost` geht zum Entwickeln.
- **Öffentlicher Spiegel** `baeckereiSeiten/{id}`: Name, Texte, Einstellungen, Sortiment. Lesbar nur per ID.
- **Mitgliedschaft im Dokument** (`mitglieder: { uid: rolle }`) statt Custom Claims: die Regeln lesen sie direkt,
  Änderungen gelten sofort. Abfragen auf Bestellungen filtern nach `baeckereiId`, die Regeln prüfen dazu die
  Mitgliedschaft im Bäckerei-Dokument – Custom Claims braucht es nicht. Das Team (Einladungen, Rollen, Rechte)
  ändern nur Functions (`functions/src/team.ts`).
- **Firestore nur über `src/services/`**, Regeltests am Emulator, Demo-Bäckerei im Seed,
  Firebase nicht im Start-Bundle (der Zettel nutzt Firestore Lite, die Verwaltung wird nachgeladen).

Bewusst **anders** als Kaydo:
- **Keine Client-Verschlüsselung** – Bäckerei und Functions müssen Bestellungen lesen. Schutz über Regeln.
- **Bestellungen nur über eine Function** (`bestellen`): Preise, Kontingente, Bestellschluss und Liefergebiet
  werden serverseitig geprüft, Kontingente in einer Transaktion gezählt.
- **Kein Kundenkonto**: Bestätigung und Abo-Verwaltung über einen geheimen Link (zufälliges Token,
  in Firestore nur als Hash gespeichert, wie das Viewer-Passwort in Kaydo).
- TypeScript. Datums- und Preislogik liegt in `src/shared/` und ist für Browser **und** Functions gedacht.

## 4. Datenmodell (Firestore)

| Collection | Inhalt | Schreibt | Ab |
|---|---|---|---|
| `subdomains/{slug}` | `{ baeckereiId }` | Function `baeckereiAnlegen` | ✅ |
| `konten/{uid}` | `{ baeckereien: { [id]: { slug, rolle } } }` – ein Konto kann bei mehreren Bäckereien Mitglied sein, Inhaberin aber nur einer (das alte Format `{ baeckereiId, slug, rolle }` wird noch gelesen) | Functions `baeckereiAnlegen`, Team | ✅ |
| `baeckereien/{id}` | Stammdaten, `mitglieder`, `inhaberUid`, Einstellungen – die Quelle für den Spiegel; dazu `touren` (Name, Straßen in Fahrtreihenfolge) und `routeBerechnen`, die intern bleiben | Function (anlegen), Mitglieder (Stammdaten, Touren) | ✅ |
| `baeckereiSeiten/{id}` | öffentlicher Teil (Typ `BaeckereiSeite`), Allowlist in `functions/src/spiegel.ts` | Function `seiteSpiegeln` | ✅ |
| `baeckereien/{id}/produkte/{pid}` | Sortiment mit `reihenfolge`, `aktiv`, `nurFirmen` (dann nicht im Spiegel) | Mitglieder | ✅ |
| `baeckereien/{id}/team/{uid}` | E-Mail, Rolle, Rechte, seit wann – für die Teamseite | Functions (Team) | ✅ |
| `einladungen/{id}` | `baeckereiId`, E-Mail, Rolle, Rechte, Ablauf, Hash des Schlüssels; lesen nur Inhaber:innen | Functions (Team) | ✅ |
| `bestellungen/{id}` | `baeckereiId`, Liefertag, Positionen mit Preis, Kunde, Adresse, Zeitfenster, Zahlart, Status, Hash des Zugangsschlüssels, `eingetragenVon` (uid, wenn die Bäckerei sie eingetragen hat) | Functions `bestellen`, `bestellungEintragen` / Mitglieder (Status bis „geliefert“) | ✅ |
| `abos/{id}` | Korb, Wochentag, Kunde, Adresse, Fenster, Status, pausiert bis, zuletzt erledigter Liefertag, Hashes der letzten zehn Links | Functions `bestellen`, `bestellungEintragen`, `aboAendern`, `aboVerwalten`, `regelmaessig` | ✅ |
| `firmen/{id}` | Geschäftskundschaft: Kontakt, Rechnungsadresse, Lieferorte, Preisliste mit Höchstmengen, Liefertage, Bestellschluss, Wochenplan (`dauer`), Hash des Links; lesen nur mit dem Recht „firmen“. Ihre Bestellungen stehen mit `firmaId` in `bestellungen/`, aber nicht in `belegung/` | Functions `firmaSpeichern`, `firmaLinkErneuern`, `firmaLoeschen`, `firmaDauer`, `regelmaessig` | ✅ |
| `belegung/{baeckereiId_datum}` | vergebene Sackerl und Stück pro Produkt, öffentlich lesbar | Functions `bestellen`, `bestellungStornieren` | ✅ |
| `mail/{id}` | E-Mails; die Function `mailVersenden` verschickt sie | Functions | ✅ |
| `drossel/{hmac}` | Zähler je IP-Adresse oder Konto mit `ablauf` (TTL), nur ein HMAC der IP | Functions | ✅ |
| `intern/drossel` | geheimes Salz für den HMAC; für den Browser zu | Functions | ✅ |

## 5. Phasen

| Phase | Inhalt | Stand |
|---|---|---|
| **0 · Fundament** | Rebranding, i18n de/en, Mandanten-Routing (Subdomain, `/b/<slug>`, `/demo`), Zettel aus Einstellungen statt Konstanten, Firestore Lite + Emulator, Regeln + Regeltests, Seed, `dev:local`, Vercel-Rewrites, neue Icons | ✅ erledigt |
| **1 · Mandanten & Login** | Registrierung in drei Schritten, Function `baeckereiAnlegen` (Adresse, Bäckerei, Konto in einer Transaktion), Trigger `seiteSpiegeln`, Regeln für Bäckereien und Konten, Anmeldung und Passwort-Reset in `/verwaltung`, Stammdaten bearbeiten | ✅ erledigt |
| **2 · Sortiment & Einstellungen** | Verwaltung mit Reitern: Sortiment (anlegen, bearbeiten, pausieren, sortieren, Allergene), Lieferung (Liefertage, Bestellschluss, Backstube, Lieferfenster, Gebühren, optionale Begrenzung der Bestellungen pro Tag (0 = unbegrenzt, Plätze auf dem Zettel abschaltbar), Kartenzahlung, Liefergebiet) mit Vorschau, Bereitschafts-Check; Regeln prüfen Produkte und Einstellungen, der Spiegel bereinigt sie | ✅ erledigt |
| **3 · Bestellen** | Function `bestellen` (prüft gegen die veröffentlichte Seite, zählt Belegung in einer Transaktion, Wiener Zeit), Bestätigungs- und Storno-E-Mails über die Function `mailVersenden`, Seite zum Ansehen/Stornieren per Link mit Schlüssel, Verwaltung „Bestellungen“ mit Status, Backliste und Packzetteln zum Drucken | ✅ erledigt |
| **4 · Betrieb** | Bestellungen bis zum Bestellschluss ändern (Korb, Fenster, Notiz, Erinnerung) mit Umrechnung der Belegung; E-Mail an die Bäckerei bei neuen, geänderten und stornierten Bestellungen (abschaltbar); Erinnerung am Vorabend (geplante Function alle 15 Minuten, abwählbar); Tour-Ansicht mit Google-Maps-Routen; CSV-Export | ✅ erledigt |
| **5 · Abo** | Abo beim Bestellen („jeden … wieder“), ohne Konto; geplante Function legt die nächste Bestellung an, sobald der Tag bestellbar ist (kürzt bei Knappheit, fällt bei ausverkauft mit E-Mail aus); Abo-Seite per Link: pausieren bis, fortsetzen, ändern, kündigen (storniert offene, vom Abo angelegte Bestellungen); jede Abo-E-Mail bringt einen frischen Link; Verwaltung „Abos“ mit Summen pro Wochentag | ✅ erledigt |
| **6 · Auftritt, Team, Stammdaten** | Logo und Farbe, Mitarbeiter:innen einladen, Kontakt/Impressum, Adresse ändern – siehe [PLAN-PHASE6.md](PLAN-PHASE6.md) | ✅ erledigt |
| **7 · Firmen** | Schritt 1: Firmen mit Preisliste, Orten und eigenem Bestellschluss, Bestellblatt unter `/b2b/<id>` mit geheimem Link, Zahlung auf Rechnung (ausgestellt von der Bäckerei), eigenes Recht im Team, getrennte Auswertung. Schritt 2: Dauerbestellung je Wochentag und Ort mit Pause; die Function `regelmaessig` legt daraus die Bestellungen an. Schritt 3: Ansicht „Produktion“ je Tag (Haushalte, Firmen, erwartete Abos; was bis wann fertig sein muss) und Lieferscheine je Lieferort zum Drucken. Schritt 4: Monatsaufstellung je Firma als Vorlage für die Rechnung, zum Drucken und als CSV. Schritt 5: Gebäck nur für Firmen, das nicht auf dem Zettel steht | ✅ erledigt |
| **Danach** | Vor dem Start, Recht, Betrieb, technische Schulden – siehe [NAECHSTE-SCHRITTE.md](NAECHSTE-SCHRITTE.md) | offen |

Jede Phase endet mit `npm test`, `npm run test:emulator` und `npm run build`.

## 6. Offen

- **Autorisierte Domains in Firebase Auth:** Links in Firebase-E-Mails (Bestätigung, Passwort) führen auf die
  Hauptdomain zurück, weil Firebase keine Wildcards kennt. `semmelpost.at` muss dort eingetragen sein.
  Für „Mit Google anmelden“ reicht derselbe Eintrag: Das SDK lässt Subdomains einer autorisierten Domain
  zu, das Popup funktioniert also auch unter `kornblume.semmelpost.at`. Den Anbieter Google in der
  Konsole einschalten (Authentication → Anmeldemethoden). Mit „ein Konto pro E-Mail-Adresse“ landet,
  wer sich mit derselben Gmail-Adresse einmal mit Passwort und einmal mit Google anmeldet, im selben Konto.
- **Eine Anmeldung pro Adresse:** Firebase merkt sich die Anmeldung pro Origin. Wer auf der Hauptdomain
  registriert, meldet sich unter der Adresse der Bäckerei noch einmal an. Ein Single Sign-on über Subdomains
  bräuchte eigene Session-Cookies – vorerst nicht.
- ~~Bäckerei und Konto löschen; Bestellungen nach einer Frist löschen~~ – umgesetzt: `functions/src/loeschen.ts`
  und `functions/src/aufraeumen.ts` (Fristen in `src/shared/fristen.ts`, siehe [RECHT.md](RECHT.md)).
- **Missbrauch:** `bestellen` ist ohne Konto aufrufbar. Grenzen gibt es (Kapazität, Kontingente, drei offene
  Bestellungen pro E-Mail und Tag, Drossel je IP). **Firebase App Check** verlangen die Functions standardmäßig
  (`APP_CHECK_PFLICHT`, siehe README); vor dem Start in der Konsole reCAPTCHA Enterprise einrichten.
- Zeitzone: alle Bäckereien rechnen in `Europe/Vienna` (`src/shared/zeit.ts`); pro Bäckerei einstellbar, wenn nötig.

- Echte Domain registrieren und auf Vercel mit Wildcard (`*.semmelpost.at`) einrichten – braucht Vercel-Nameserver.
- Firebase-Projekt anlegen (Blaze-Tarif für Functions in `europe-west3`).
- E-Mail-Versand: Brevo-SMTP-Schlüssel als Secret setzen (siehe README).
- Geplante Functions (`regelmaessig`) brauchen Cloud Scheduler; im Emulator laufen sie nicht von selbst –
  `erinnere()` ist in `tests/emulator/bestellung.test.ts` getestet.

