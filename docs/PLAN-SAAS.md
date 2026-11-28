# Plan: Vom Radlbäckerin-Mockup zur Semmelpost

> Stand: November 2026. Was und warum: [KONZEPT.md](KONZEPT.md). Vorbild für Architektur und Regeln ist
> **0815memories (Kaydo)**. **Phase 0 bis 2 sind umgesetzt**, Phase 3 (Bestellen) ist als Nächstes dran.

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
 ├── Firebase Auth ───── nur Bäckereien: E-Mail/Passwort, bestätigte Adresse Pflicht
 ├── Firestore ──────── alle Daten; firestore.rules entscheiden jeden Zugriff
 ├── Cloud Functions ── baeckereiAnlegen, seiteSpiegeln(Produkt); später Bestellung, E-Mails
 │   (v2, europe-west3, functions/, mit esbuild gebündelt)
 └── Vercel ─────────── Wildcard-Domain *.semmelpost.at, Startseite vorgerendert
```

Übernommen aus Kaydo:
- **Adress-Registry** `subdomains/{slug}` → `{ baeckereiId }`, nur per Function geschrieben (Transaktion,
  eindeutig, reservierte Namen gesperrt). Regeln für den Slug: `src/shared/subdomain.ts`.
- **Subdomain-Erkennung** `src/lib/ziel.ts` mit Fallback `/b/<slug>`; `*.localhost` geht zum Entwickeln.
- **Öffentlicher Spiegel** `baeckereiSeiten/{id}`: Name, Texte, Einstellungen, Sortiment. Lesbar nur per ID.
- **Mitgliedschaft im Dokument** (`mitglieder: { uid: rolle }`) statt Custom Claims: die Regeln lesen sie direkt,
  Änderungen gelten sofort. Claims kommen erst, wenn Abfragen sie brauchen (Bestellungen, Phase 3).
  Einladungen für Mitarbeiter:innen folgen (Vorlage: `membership.js`).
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
| `konten/{uid}` | `{ baeckereiId, slug, rolle }` – ein Konto, eine Bäckerei | Function `baeckereiAnlegen` | ✅ |
| `baeckereien/{id}` | Stammdaten, `mitglieder`, `inhaberUid`, Einstellungen – die Quelle für den Spiegel | Function (anlegen), Mitglieder (Stammdaten) | ✅ |
| `baeckereiSeiten/{id}` | öffentlicher Teil (Typ `BaeckereiSeite`), Allowlist in `functions/src/spiegel.ts` | Function `seiteSpiegeln` | ✅ |
| `baeckereien/{id}/produkte/{pid}` | Sortiment mit `reihenfolge`, `aktiv` | Mitglieder | ✅ |
| `bestellungen/{id}` | `baeckereiId`, Liefertag, Positionen mit Preis, Adresse, Zeitfenster, Zahlart, Status | Function / Bäckerei (Status) | 3 |
| `abos/{id}` | Korb, Wochentag, pausiert bis, Hash des Verwaltungs-Links | Function | 5 |
| `belegung/{baeckereiId_datum}` | vergebene Sackerl und Stück pro Produkt, öffentlich lesbar | Function | 3 |

## 5. Phasen

| Phase | Inhalt | Stand |
|---|---|---|
| **0 · Fundament** | Rebranding, i18n de/en, Mandanten-Routing (Subdomain, `/b/<slug>`, `/demo`), Zettel aus Einstellungen statt Konstanten, Firestore Lite + Emulator, Regeln + Regeltests, Seed, `dev:local`, Vercel-Rewrites, neue Icons | ✅ erledigt |
| **1 · Mandanten & Login** | Registrierung in drei Schritten, Function `baeckereiAnlegen` (Adresse, Bäckerei, Konto in einer Transaktion), Trigger `seiteSpiegeln`, Regeln für Bäckereien und Konten, Anmeldung und Passwort-Reset in `/verwaltung`, Stammdaten bearbeiten | ✅ erledigt |
| **2 · Sortiment & Einstellungen** | Verwaltung mit Reitern: Sortiment (anlegen, bearbeiten, pausieren, sortieren, Allergene), Lieferung (Liefertage, Bestellschluss, Backstube, Lieferfenster, Gebühren, Kapazität, Kartenzahlung, Liefergebiet) mit Vorschau, Bereitschafts-Check; Regeln prüfen Produkte und Einstellungen, der Spiegel bereinigt sie | ✅ erledigt |
| **3 · Bestellen** | Function `bestellen`, Belegung, Bestätigungs-E-Mail mit Link, Bestellübersicht | als Nächstes |
| **4 · Betrieb** | Back-, Pack-, Tourliste (druckbar), Status, Storno | |
| **5 · Abo** | Abos ohne Konto, Pausieren per Link, automatische Bestellungen pro Liefertag | |
| **später** | Logo und Akzentfarbe (braucht Firebase Storage), Manifest pro Bäckerei, Adresse ändern, Mitarbeiter:innen einladen | |

Jede Phase endet mit `npm test`, `npm run test:emulator` und `npm run build`.

## 6. Offen

- **Autorisierte Domains in Firebase Auth:** Links in Firebase-E-Mails (Bestätigung, Passwort) führen auf die
  Hauptdomain zurück, weil Firebase keine Wildcards kennt. `semmelpost.at` muss dort eingetragen sein.
- **Eine Anmeldung pro Adresse:** Firebase merkt sich die Anmeldung pro Origin. Wer auf der Hauptdomain
  registriert, meldet sich unter der Adresse der Bäckerei noch einmal an. Ein Single Sign-on über Subdomains
  bräuchte eigene Session-Cookies – vorerst nicht.
- Bäckerei und Konto löschen (DSGVO) – mit Phase 3, wenn es Bestellungen gibt.

- Echte Domain registrieren und auf Vercel mit Wildcard (`*.semmelpost.at`) einrichten – braucht Vercel-Nameserver.
- Firebase-Projekt anlegen (Blaze-Tarif für Functions in `europe-west3`).
- E-Mail-Versand für Phase 3 wählen (z. B. Firebase-Erweiterung „Trigger Email“ mit einem SMTP-Dienst).
- Zeitzone: `src/shared/liefertage.ts` rechnet in Ortszeit. Die Functions laufen in UTC und müssen vorher in
  die Zeitzone der Bäckerei (`Europe/Vienna`) umrechnen.
