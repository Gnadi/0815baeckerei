# Plan: Vom Radlbäckerin-Mockup zur Semmelpost

> Stand: November 2026. Was und warum: [KONZEPT.md](KONZEPT.md). Vorbild für Architektur und Regeln ist
> **0815memories (Kaydo)**. **Phase 0 ist umgesetzt**, Phase 1 ist als Nächstes dran.

## 1. Ziel

- `semmelpost.at` → Startseite, später Registrierung und Anmeldung der Bäckereien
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
 ├── Firebase Auth ───── nur Bäckereien: E-Mail/Passwort, bestätigte Adresse Pflicht   (Phase 1)
 ├── Firestore ──────── alle Daten; firestore.rules entscheiden jeden Zugriff
 ├── Cloud Functions ── Adressen vergeben, Claims, Seite spiegeln, Bestellung annehmen, E-Mails
 │   (v2, europe-west3)                                                                 (ab Phase 1)
 └── Vercel ─────────── Wildcard-Domain *.semmelpost.at, Startseite vorgerendert
```

Übernommen aus Kaydo:
- **Adress-Registry** `subdomains/{slug}` → `{ baeckereiId }`, nur per Function geschrieben (Transaktion,
  eindeutig, reservierte Namen gesperrt). Regeln für den Slug: `src/shared/subdomain.ts`.
- **Subdomain-Erkennung** `src/lib/ziel.ts` mit Fallback `/b/<slug>`; `*.localhost` geht zum Entwickeln.
- **Öffentlicher Spiegel** `baeckereiSeiten/{id}`: Name, Texte, Einstellungen, Sortiment. Lesbar nur per ID.
- **Custom Claims** `{ baeckereiId, rolle }` per Trigger (Vorlage: `adminClaims.js`), Einladungen für Mitarbeiter:innen.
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
| `subdomains/{slug}` | `{ baeckereiId }` | Function | 0 (Regeln), 1 (Function) |
| `baeckereiSeiten/{id}` | öffentlicher Teil (Typ `BaeckereiSeite` in `src/shared/typen.ts`) | Function (Spiegel) | 0 (Regeln), 1 |
| `baeckereien/{id}` | Name, Mitglieder, Einstellungen, Texte – die Quelle für den Spiegel | Inhaber:in | 1 |
| `baeckereien/{id}/produkte/{pid}` | Sortiment | Inhaber:in, Mitarbeiter:innen | 2 |
| `bestellungen/{id}` | `baeckereiId`, Liefertag, Positionen mit Preis, Adresse, Zeitfenster, Zahlart, Status | Function / Bäckerei (Status) | 3 |
| `abos/{id}` | Korb, Wochentag, pausiert bis, Hash des Verwaltungs-Links | Function | 5 |
| `belegung/{baeckereiId_datum}` | vergebene Sackerl und Stück pro Produkt, öffentlich lesbar | Function | 3 |

## 5. Phasen

| Phase | Inhalt | Stand |
|---|---|---|
| **0 · Fundament** | Rebranding, i18n de/en, Mandanten-Routing (Subdomain, `/b/<slug>`, `/demo`), Zettel aus Einstellungen statt Konstanten, Firestore Lite + Emulator, Regeln + Regeltests, Seed, `dev:local`, Vercel-Rewrites, neue Icons | ✅ erledigt |
| **1 · Mandanten & Login** | Registrierung (Konto → E-Mail bestätigen → Bäckerei + Adresse), Functions: Adresse vergeben, Claims, Spiegel `baeckereiSeiten`; Anmeldung in `/verwaltung` | als Nächstes |
| **2 · Sortiment & Einstellungen** | Verwaltung für Produkte, Liefertage, Gebiet, Texte, Logo/Farbe; Manifest pro Bäckerei | |
| **3 · Bestellen** | Function `bestellen`, Belegung, Bestätigungs-E-Mail mit Link, Bestellübersicht | |
| **4 · Betrieb** | Back-, Pack-, Tourliste (druckbar), Status, Storno | |
| **5 · Abo** | Abos ohne Konto, Pausieren per Link, automatische Bestellungen pro Liefertag | |

Jede Phase endet mit `npm test`, `npm run test:regeln` und `npm run build`.

## 6. Offen

- Echte Domain registrieren und auf Vercel mit Wildcard (`*.semmelpost.at`) einrichten – braucht Vercel-Nameserver.
- Firebase-Projekt anlegen (Blaze-Tarif für Functions in `europe-west3`).
- E-Mail-Versand für Phase 3 wählen (z. B. Firebase-Erweiterung „Trigger Email“ mit einem SMTP-Dienst).
- Zeitzone: `src/shared/liefertage.ts` rechnet in Ortszeit. Die Functions laufen in UTC und müssen vorher in
  die Zeitzone der Bäckerei (`Europe/Vienna`) umrechnen.
