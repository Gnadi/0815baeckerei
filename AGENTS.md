# Arbeiten an Semmelpost – Hinweise für Coding-Agents

Semmelpost ist eine Bestellseite für Bäckereien mit Hauszustellung: React + Vite + TypeScript im Browser,
Firebase (Auth, Firestore, Cloud Functions in `functions/`) dahinter, Mandanten über Subdomains.
Konzept: `docs/KONZEPT.md`, Plan und Stand: `docs/PLAN-SAAS.md`.

## Befehle

| | |
| --- | --- |
| `npm run dev` | Dev-Server, Demo-Bäckerei unter `/demo` ohne Firebase |
| `npm run dev:local` | Functions bauen, Emulatoren + Seed + Dev-Server, Bäckerei unter `kornblume.localhost:5173` |
| `npm test` | Vitest |
| `npm run test:emulator` | `firestore.rules` und die Logik der Functions gegen den Emulator (braucht Java ab 25) |
| `npm run adressregister` | Adressregister des BEV neu laden und `public/adressen/` erzeugen (120 MB Download, einmal im Jahr) |
| `npm run build` | Typecheck, Build, Vorrendern der Startseite |
| `npm --prefix functions run build` | Functions typprüfen und bündeln |

Vor jedem Commit: `npm test` und `npm run build`. Bei Änderungen an `firestore.rules`, an
Firestore-Abfragen oder an `functions/` zusätzlich `npm run test:emulator` und den Functions-Build.

## Regeln, die leicht brechen

- **Berechtigungen stehen in `firestore.rules`, nicht in der Oberfläche.** Jede Regeländerung braucht einen
  Test in `tests/emulator/regeln.test.ts`. Was eine Function schreibt (Adressen, öffentliche Seiten, Bestellungen), darf der
  Browser nicht schreiben.
- **Bäckereien sind völlig getrennt.** Keine Bäckerei liest oder ändert etwas von einer anderen. Die Regeln
  prüfen die Mitgliedschaft im Dokument der Bäckerei; jede Function, die eine Bäckerei-ID annimmt, prüft sie
  mit `istBaeckereiId` (`functions/src/anlegen.ts`) und danach selbst `mitgliedschaftAus`/`darf` für *diese*
  Bäckerei – oder sie kommt über einen Schlüssel aus einem Link. Neue Zugriffe bekommen einen Fall in
  `tests/emulator/trennung.test.ts` (Functions) und im Abschnitt „Trennung der Bäckereien“ von
  `regeln.test.ts` und `speicher.test.ts`, jeweils mit der Inhaberin einer *anderen* Bäckerei.
- **Was nur eine Function schreiben darf, schreibt nur sie:** `subdomains/`, `konten/`, `baeckereiSeiten/`,
  das Anlegen von `baeckereien/` und deren `mitglieder`, `bestellungen/` (außer dem Status), `belegung/`, `abos/`, `firmen/`, `mail/`.
  Die Logik liegt in eigenen Modulen (`functions/src/anlegen.ts`, `spiegel.ts`, `bestellung.ts`, `abo.ts`, `firmen.ts`, `dauer.ts`), die Firestore
  als Parameter bekommen und nichts aus firebase-admin zur Laufzeit importieren – so testet `tests/emulator/`
  sie mit seiner eigenen Kopie.
- **Bestellungen prüft der Server gegen die veröffentlichte Seite** (`baeckereiSeiten/`), nie gegen Angaben aus
  dem Browser: Preise, Kontingente, Termine. Belegung wird nur in derselben Transaktion gezählt.
- **Zeit:** Die Functions laufen in UTC. Alles, was mit Liefertagen rechnet, bekommt `wandzeit(jetzt)`
  (`src/shared/zeit.ts`), nicht `new Date()`.
- **Links in E-Mails** kommen aus der Function-Variable `BAECKEREI_URL`, nie aus der Anfrage.
- **Die Adresse einer Bäckerei kann sich ändern** (`functions/src/adresse.ts`). Links in E-Mails nehmen den
  `slug` der öffentlichen Seite, nicht den in einer Bestellung oder einem Abo gespeicherten. Alte Adressen
  leiten zwölf Monate weiter (`subdomains/{alt}.weiterleitung`, der Browser folgt in `BaeckereiApp.tsx`).
- **Schlüssel in Links** (Bestellung, Abo, Einladung) werden nur als SHA-256-Hash gespeichert und mit `gleich()` (zeitkonstant)
  verglichen; beides steht in `functions/src/schluessel.ts`. Ein Abo behält die Hashes der letzten zehn Links; jede Abo-E-Mail bringt einen neuen mit.
- **Abo-Aktionen betreffen nur Bestellungen mit `ausAbo: true`** – die Bestellung, mit der ein Abo entstand,
  hat ihren eigenen Link und bleibt beim Pausieren und Kündigen stehen.
- **E-Mail-Texte** stehen in `src/locales/*/mail.json` (gleiche Schlüssel, ein Test prüft das) und werden in
  die Functions gebündelt, nicht in den Browser.
- **Neue öffentliche Felder** einer Bäckerei gehören ausdrücklich in die Allowlist in `functions/src/spiegel.ts`.
- **Firestore nur über `src/services/`** und nur über `src/config/firestore.ts`. Daten aus Firestore laufen
  durch eine Prüfung wie `services/pruefeSeite.ts`, bevor die Oberfläche sie sieht.
- **`src/shared/` importiert weder React noch Firebase noch den Browser** – der Code ist auch für die
  Cloud Functions gedacht. `src/demo/demoDaten.ts` importiert zur Laufzeit gar nichts (das Seed-Skript lädt
  es direkt mit Node).
- **Jeder Text steht in `src/locales/de/` und `src/locales/en/`** mit denselben Schlüsseln (ein Test prüft das).
  Inhalte der Bäckerei (Produktnamen, Gruß) werden nicht übersetzt.
- **Die Startseite wird in Node vorgerendert** (`src/seiten/Landing.tsx`): beim Rendern kein `window`,
  `document` oder Speicher. Auf Deutsch übernimmt der Browser das HTML (`hydrateRoot` in `src/main.tsx`):
  `src/entry-server.tsx` muss denselben Baum rendern wie der Browser, sonst baut React die Seite neu auf
  und der LCP kommt erst nach dem JavaScript.
- **Die Adress- und die Spracherkennung gibt es zweimal**: `src/lib/ziel.ts` bzw. `browserSprache` (`src/i18n/index.ts`)
  und das Inline-Skript in `index.html`. Ändert sich eine, muss die andere mit (Tests vergleichen die Muster).
- **Kein Kundenkonto.** Kund:innen bestellen und verwalten Abos ohne Anmeldung, Firmen über ihren geheimen Link; nur Bäckereien haben Konten.
- **Bezahlt wird an der Tür** (bar, Karte wenn die Bäckerei es eingestellt hat), nur von Firmen auf Rechnung, die die
  Bäckerei selbst ausstellt. Keine Online-Zahlung und keine Rechnungen einbauen; `zahlung: 'rechnung'` schreibt nur `functions/src/firmen.ts`.
- **Firmen (Hotels, Cafés, Büros) sind nie öffentlich:** Name, Preisliste, Orte und Mengen stehen nicht in `baeckereiSeiten/` und
  nicht in `belegung/` (beides liest jede:r). Ihre Bestellungen liegen mit `firmaId` in `bestellungen/`; wer dort Plätze, Kontingente,
  Grenzen je E-Mail oder Statistiken der Haushalte rechnet, lässt sie aus (`zaehltJeEmail`, `ohneFirmen`). Produktion, Tour und Packzettel nehmen sie mit.
  Je Firma, Ort und Liefertag gibt es genau eine Bestellung mit fester ID.
- **Gebäck nur für Firmen** (`nurFirmen: true` am Produkt) steht nie in `baeckereiSeiten/`. Alles für Haushalte rechnet mit `seitenKontext` und kennt es
  nicht; alles für Firmen nimmt `firmenKontext` (`functions/src/firmenBestellung.ts`). Ob eine Firma es sieht und bekommt, entscheidet ihre Preisliste.
- **Produktion und Lieferscheine** (`src/lib/produktion.ts`, `src/verwaltung/Lieferscheine.tsx`) rechnen nur aus Bestellungen, Abos und Sortiment;
  nichts davon wird gespeichert. Fehlt eine Quelle, steht das sichtbar dabei: Eine Backmenge ohne Abos oder ein Lieferschein ohne
  Allergene darf nicht vollständig aussehen. Ein Lieferschein ist keine Rechnung und trägt die Nummer der Bestellung.
- **Die Monatsaufstellung** (`src/lib/aufstellung.ts`) ist die Vorlage für die Rechnung, nicht die Rechnung: keine Rechnungsnummer, kein
  Steuersatz. Sie zählt alles nicht Stornierte bis heute mit den Preisen, die in den Bestellungen stehen, nie mit der aktuellen Preisliste.
- **Dauerbestellungen der Firmen** (`functions/src/dauer.ts`) legen echte Bestellungen mit `ausDauer: true` an, für alle Tage, die die Firma
  gerade bestellen könnte. Geändert wird immer über `gleicheDauerAb` (beliebig oft wiederholbar), nie an einzelnen Bestellungen vorbei. Wer eine
  solche Bestellung von Hand ändert oder storniert, setzt `ausDauer: false` oder den Status – dann fasst der Abgleich sie nicht mehr an.
  Was eine Firma, ihre Preise oder Orte ändert, setzt `dauerAb: ''` und ruft danach `versucheAbgleich`.
- **Grenzen gibt es zweimal:** Stammdaten in `GRENZEN` (`src/shared/neueBaeckerei.ts`), Produkte und Einstellungen
  in `src/shared/pruefen.ts` – und jeweils in `firestore.rules`. Beide gleich halten. Was Regeln nicht prüfen können
  (jedes Element einer Liste, Reihenfolge von Uhrzeiten), fängt `src/shared/bereinigen.ts` beim Veröffentlichen ab.
- **Links der Bäckerei auf dem öffentlichen Zettel** (`kanaele`: Instagram, Facebook, WhatsApp, Google) sind pro Anbieter
  auf dessen Adressen beschränkt, mit https und ohne Weiterleitung. Die Muster stehen zweimal: `KANAL_MUSTER` in
  `src/shared/kanaele.ts` und `gueltigeKanaele` in `firestore.rules`; der Spiegel prüft sie ein drittes Mal. Neue Anbieter
  an allen drei Stellen und in `tests/emulator/regeln.test.ts` ergänzen.
- **Grenzen für Bilder** (Plätze und Größe der Fotos, Größe der Logos) stehen in `src/shared/bilder.ts` und gelten für Browser
  und Functions; die Logo-Grenze steht zusätzlich in `storage.rules` (`tests/bilder.test.ts` vergleicht).
- **Laden in einem Effekt:** mit `let aktiv` gegen späte Antworten nach einem Wechsel; Fehler zeigen (`fehlerCode`) oder,
  wo die Seite bewusst ohne auskommt, mindestens `console.warn` mit Grund – nie still verschlucken.
- **Neue Firestore-Abfragen** mit Gleichheit und Bereich auf verschiedenen Feldern brauchen einen Index in
  `firestore.indexes.json` und einen Eintrag in `tests/indizes.test.ts`; der Emulator merkt einen fehlenden Index nicht.
- **Produkte immer vollständig schreiben** (`services/sortiment.ts`): Die Regeln prüfen das ganze Dokument, ein
  Teil-Update eines alten Produkts ohne alle Felder würde abgelehnt.
- **Beispielfotos der Social-Media-Beiträge** liegen in `public/beispielfotos/<motiv>.webp`, eines je Eintrag in `MOTIVE`, dazu eine 240-px-Vorschau in `public/beispielfotos/klein/`
  (`src/shared/beitraege.ts`, ein Test prüft das). Nur frei lizenzierte Fotos; Quelle und Fotograf:in in
  `docs/BEISPIELFOTOS.md`. Eigene Fotos des Teams liegen in Storage (`fotos/`, höchstens 24 Plätze); der Browser greift darauf
  nie direkt zu – auflisten, lesen, hochladen und löschen nur über die Functions in `functions/src/fotos.ts`.
- **Status unterwegs geht über den Puffer** (`src/lib/zustellPuffer.ts`), nie direkt: Firestore Lite verwirft Schreibvorgänge
  ohne Netz. Im Puffer stehen nur Bestell-IDs und Status, keine Personendaten. Touren (`baeckereien/{id}.touren`) sind intern;
  die Höchstzahl steht in `src/lib/touren.ts` und `firestore.rules`.
- **Adressen der Kundschaft gehen an keinen Kartendienst**, außer jemand tippt auf einen Google-Maps-Link. Die Route rechnet der
  Browser (`src/lib/route.ts`) mit `public/adressen/`; diese Dateien erzeugt nur `npm run adressregister`, nie von Hand ändern.
  Die Quellenangabe mit Stichtag in der Tour-Ansicht schreibt die Lizenz vor.
- **Löschen nimmt alles mit:** `loescheBaeckerei` (`functions/src/loeschen.ts`) löscht jede Collection und jeden
  Storage-Ordner einer Bäckerei. Neue Daten mit `baeckereiId` oder unter `baeckereien/{id}/` dort ergänzen, mit Fall in
  `tests/emulator/loeschen.test.ts`.
- **Rechtstexte** (`recht.json`: Nutzungsbedingungen, AVV) inhaltlich geändert → `RECHTSTEXTE_VERSION`
  (`src/shared/recht.ts`) erhöhen und `docs/RECHT.md` nachziehen. Der Bestellknopf heißt „Zahlungspflichtig bestellen“
  (§ 8 FAGG) – nicht umbenennen.
- **Nie echte Daten oder echte Projekte.** Nur Emulatoren (`demo-semmelpost`) und die erfundene Demo-Bäckerei.

## Bekannte Stolperstelle

Das Firebase-CLI schickt eigene Anfragen über `HTTPS_PROXY` und beachtet `NO_PROXY` nicht. Läuft es hinter
einem Proxy (z. B. in einer Cloud-Sandbox), scheitert das Anmelden der Firestore-Trigger im Functions-Emulator
mit „upstream request failed“, und der Storage-Emulator erreicht für `firestore.get` in `storage.rules` die
Firestore-Daten nicht (jedes „erlaubt“ wird zu „verboten“). Die beiden betroffenen Tests in
`tests/emulator/speicher.test.ts` laufen deshalb nur ohne Proxy. Ohne Proxy (lokal und in der CI,
`.github/workflows/pruefen.yml`) tritt beides nicht auf.

## Stil

- 2 Leerzeichen, einfache Anführungszeichen, keine Semikolons. Bezeichner und Kommentare auf Deutsch.
- Kommentare erklären das *Warum*, in ganzen Sätzen.
- Commit-Betreff im Imperativ, sagt was sich ändert; der Text erklärt warum.
- Nicht deployen und nichts gegen ein echtes Firebase-Projekt ausführen.
