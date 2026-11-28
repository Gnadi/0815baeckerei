# Semmelpost

**Frühstück vom Bäcker, direkt an die Haustür.** Semmelpost ist eine kostenlose Bestellseite für Bäckereien
mit Hauszustellung: Jede Bäckerei bekommt ihre eigene Adresse (`kornblume.semmelpost.at`), ihre Kundschaft
bestellt ohne Konto bis zum Bestellschluss am Vorabend und bezahlt an der Tür.

- Konzept und Entscheidungen: [docs/KONZEPT.md](docs/KONZEPT.md)
- Umsetzungsplan und Stand: [docs/PLAN-SAAS.md](docs/PLAN-SAAS.md) – **Phase 0 (Fundament) ist fertig**,
  Bestellungen werden noch nicht abgeschickt.
- Hinweise für Coding-Agents: [AGENTS.md](AGENTS.md)

## Loslegen

```bash
npm install
npm run dev          # Startseite und Demo-Bäckerei (/demo), ohne Firebase
npm run dev:local    # Firebase-Emulatoren + Demo-Daten + Dev-Server (braucht Java)
npm test             # Logik, Adressen, Übersetzungen
npm run test:regeln  # firestore.rules gegen den Emulator (braucht Java)
npm run build        # Typecheck, Build, PWA, Vorrendern der Startseite
```

Mit `npm run dev:local` ist die Emulator-Bäckerei unter **http://kornblume.localhost:5173** erreichbar
(oder http://localhost:5173/b/kornblume), die Emulator-Oberfläche unter http://localhost:4000.

## Adressen

| Adresse | Seite |
|---|---|
| `semmelpost.at/` | Startseite der Plattform (vorgerendert) |
| `semmelpost.at/demo` | Demo-Bäckerei ohne Firebase, mit Zeitmaschine |
| `<slug>.semmelpost.at/` | Frühstückszettel der Bäckerei |
| `<slug>.semmelpost.at/verwaltung` | Verwaltung (ab Phase 1 mit Anmeldung) |
| `…/b/<slug>/…` | dasselbe ohne Subdomain (lokal, Vercel-Vorschauen) |

Die Hauptdomain kommt aus `VITE_HAUPTDOMAIN` (Standard `semmelpost.at`). Für Subdomains braucht Vercel eine
Wildcard-Domain `*.semmelpost.at` – das geht nur mit den Vercel-Nameservern.

## Aufbau

```
src/
  shared/      Typen, Liefertage, Preise, Adress-Regeln – ohne React und Firebase (auch für Functions)
  lib/         Browser-Helfer: welche Seite (ziel.ts), Formate, Lieferdaten
  i18n/        i18next; Texte in src/locales/{de,en}/
  services/    alle Firestore-Zugriffe
  config/      Firebase (lazy, Emulator per VITE_USE_EMULATOR)
  shop/        der Frühstückszettel
  seiten/      Startseite, Router pro Bäckerei
  verwaltung/  Verwaltung der Bäckerei (Platzhalter bis Phase 1)
  demo/        Demo-Bäckerei
firestore.rules, tests/regeln/   Berechtigungen und ihre Tests
scripts/       Seed für den Emulator, Vorrendern, Schriften zuschneiden
```

### Ladezeit & PWA

- **Vorgerendert:** `npm run build` rendert die Startseite zu HTML (`src/entry-server.tsx`, `scripts/prerender.mjs`).
  Auf der Adresse einer Bäckerei blendet ein kleines Skript in `index.html` sie aus und zeigt bis zum Start einen leeren Zettel.
- **Schriften** liegen zugeschnitten in `src/fonts` (Newsreader und Shantell Sans, nur Latein + deutsche Zeichen).
  Neu erzeugen mit `scripts/schriften-zuschneiden.sh`.
- **Firebase** lädt nur auf Bäckerei-Seiten, und dort nur Firestore Lite. Motion wird schlank geladen (`LazyMotion`).
- **PWA:** installierbar, offline nutzbar, mit Install- und Offline-Hinweis.
