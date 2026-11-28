# Arbeiten an Semmelpost – Hinweise für Coding-Agents

Semmelpost ist eine Bestellseite für Bäckereien mit Hauszustellung: React + Vite + TypeScript im Browser,
Firebase (Auth, Firestore, später Cloud Functions) dahinter, Mandanten über Subdomains.
Konzept: `docs/KONZEPT.md`, Plan und Stand: `docs/PLAN-SAAS.md`.

## Befehle

| | |
| --- | --- |
| `npm run dev` | Dev-Server, Demo-Bäckerei unter `/demo` ohne Firebase |
| `npm run dev:local` | Emulatoren + Seed + Dev-Server, Bäckerei unter `kornblume.localhost:5173` |
| `npm test` | Vitest |
| `npm run test:regeln` | `firestore.rules` gegen den Emulator (braucht Java) |
| `npm run build` | Typecheck, Build, Vorrendern der Startseite |

Vor jedem Commit: `npm test` und `npm run build`. Bei Änderungen an `firestore.rules` oder an
Firestore-Abfragen zusätzlich `npm run test:regeln`.

## Regeln, die leicht brechen

- **Berechtigungen stehen in `firestore.rules`, nicht in der Oberfläche.** Jede Regeländerung braucht einen
  Test in `tests/regeln/`. Was eine Function schreibt (Adressen, öffentliche Seiten, Bestellungen), darf der
  Browser nicht schreiben.
- **Firestore nur über `src/services/`** und nur über `src/config/firestore.ts`. Daten aus Firestore laufen
  durch eine Prüfung wie `services/pruefeSeite.ts`, bevor die Oberfläche sie sieht.
- **`src/shared/` importiert weder React noch Firebase noch den Browser** – der Code ist auch für die
  Cloud Functions gedacht. `src/demo/demoDaten.ts` importiert zur Laufzeit gar nichts (das Seed-Skript lädt
  es direkt mit Node).
- **Jeder Text steht in `src/locales/de/` und `src/locales/en/`** mit denselben Schlüsseln (ein Test prüft das).
  Inhalte der Bäckerei (Produktnamen, Gruß) werden nicht übersetzt.
- **Die Startseite wird in Node vorgerendert** (`src/seiten/Landing.tsx`): beim Rendern kein `window`,
  `document` oder Speicher.
- **Die Adress-Erkennung gibt es zweimal**: `src/lib/ziel.ts` und das Inline-Skript in `index.html`.
  Ändert sich eine, muss die andere mit.
- **Kein Kundenkonto.** Kund:innen bestellen und verwalten Abos ohne Anmeldung; nur Bäckereien haben Konten.
- **Bezahlt wird nur an der Tür** (bar, Karte wenn die Bäckerei es eingestellt hat). Keine Online-Zahlung einbauen.
- **Nie echte Daten oder echte Projekte.** Nur Emulatoren (`demo-semmelpost`) und die erfundene Demo-Bäckerei.

## Stil

- 2 Leerzeichen, einfache Anführungszeichen, keine Semikolons. Bezeichner und Kommentare auf Deutsch.
- Kommentare erklären das *Warum*, in ganzen Sätzen.
- Commit-Betreff im Imperativ, sagt was sich ändert; der Text erklärt warum.
- Nicht deployen und nichts gegen ein echtes Firebase-Projekt ausführen.
