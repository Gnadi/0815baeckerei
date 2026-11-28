# Plan Phase 6: Auftritt, Team und Stammdaten

> Stand: November 2026 · abgestimmt; 6a–6f umgesetzt. Baut auf Phase 0–5 auf
> ([PLAN-SAAS.md](PLAN-SAAS.md)); Vorbild für Einladungen ist `functions/membership.js` in 0815memories.

## Ziel

1. **Logo und Farbe pro Bäckerei** – der Zettel, die Bestell- und Abo-Seiten und die E-Mails sehen nach der
   Bäckerei aus, nicht nur nach Semmelpost.
2. **Mitarbeiter:innen einladen** – mehrere Konten pro Bäckerei, mit Rollen; Einladung per Link, entfernen,
   offene Einladungen zurückziehen.
3. **Stammdaten ändern** – heute gehen Name, Ort, Gruß, Unterschrift, „Wer backt hier?“ und Sprache schon.
   Neu: **die Adresse (Subdomain) ändern**, ohne dass Flyer und alte E-Mail-Links ins Leere führen, und
   **Kontakt- und Impressumsangaben**, die eine gewerbliche Bestellseite in Österreich braucht (ECG § 5).

## Reihenfolge

| Schritt | Inhalt | Warum zuerst |
|---|---|---|
| **6a · Rollen und Konten** | `konten/{uid}` kann mehrere Bäckereien halten; Rollen `inhaber` und `mitarbeit` in den Regeln; Rechte pro Bereich | Grundlage für Einladungen und dafür, wer Logo, Adresse und Impressum ändern darf |
| **6b · Kontakt und Impressum** | Firmenwortlaut, Anschrift, Telefon, Kontakt-E-Mail, UID, Firmenbuch; Seite `/impressum` je Bäckerei; Kontakt in E-Mails | klein, rechtlich vor dem Start nötig |
| **6c · Team und Einladungen** | Einladung per E-Mail-Link, Annehmen (mit Konto anlegen), Liste, Entfernen, Zurückziehen | braucht 6a |
| **6d · Logo und Farbe** | Upload in Firebase Storage, Akzentfarbe mit Kontrastprüfung, Anzeige überall | braucht 6a (nur Inhaber:in) |
| **6e · Adresse ändern** | neue Subdomain, alte leitet weiter | braucht 6a; berührt Links in E-Mails |
| **6f · App-Symbol pro Bäckerei** | eigenes Manifest und Icon je Subdomain (optional) | braucht 6d |

Jeder Schritt endet wie bisher mit `npm test`, `npm run test:emulator`, Functions-Build, Build, einem
Browser-Durchlauf gegen die Emulatoren und einem eigenen Commit.

## 6a · Rollen und Konten

Heute gilt „ein Konto, eine Bäckerei“ (`konten/{uid}` = eine Bäckerei) und jedes Mitglied darf alles.

- `konten/{uid}` wird zu `{ baeckereien: { [baeckereiId]: { slug, rolle } } }`. Eine Bäckerei *anlegen* darf
  weiterhin jedes Konto nur einmal (als Inhaber:in); Mitarbeit bei weiteren Bäckereien geht.
  Bestehende Einträge werden beim nächsten Schreiben umgestellt; die Function liest beide Formen.
- Rollen und Rechte: siehe Entscheidung 1 unten.

- `firestore.rules`: neben `istMitglied()` ein `istInhaber()`; jede Regel bekommt die passende Prüfung, mit
  Tests für beide Rollen. Die Oberfläche blendet aus, was die Rolle nicht darf – geschützt wird in den Regeln.
- Mehrere Inhaber:innen sind erlaubt; die letzte kann sich nicht selbst entfernen oder herabstufen.

## 6b · Kontakt und Impressum

- Neue Felder in `baeckereien/{id}` unter `kontakt`: `firma` (Firmenwortlaut/Name), `strasse`, `plz`, `ort`,
  `telefon`, `email`, `uid` (optional), `firmenbuch` (optional), `kammer`/`behoerde` (optional, Freitext).
- Grenzen in `src/shared/neueBaeckerei.ts` und `firestore.rules` (wie bei den Stammdaten), Allowlist in
  `functions/src/spiegel.ts` – das Impressum ist öffentlich.
- Seite `/impressum` unter der Adresse der Bäckerei; Link im Fuß des Zettels. Solange Pflichtangaben fehlen,
  zeigt der Bereitschafts-Check in der Übersicht „Impressum ausfüllen“.
- E-Mails an die Kundschaft nennen Telefon und Kontakt-E-Mail der Bäckerei („Fragen? …“) und setzen sie als
  `replyTo`, damit Antworten bei der Bäckerei landen statt bei Semmelpost.

## 6c · Team und Einladungen

Ablauf, wie in 0815memories, aber mit E-Mail:

1. Inhaber:in gibt in der Verwaltung unter **Team** eine E-Mail-Adresse und die Rolle ein.
2. Function `einladen`: prüft Rolle, legt `einladungen/{hash(schluessel)}` an
   (`baeckereiId`, `email`, `rolle`, `erstelltVon`, `ablauf` = 7 Tage, `epoche`) und schreibt eine E-Mail mit
   `https://<slug>.semmelpost.at/einladung?k=<schluessel>`. Höchstens 20 offene Einladungen pro Bäckerei.
3. Die eingeladene Person öffnet den Link: ohne Konto → Konto anlegen und E-Mail bestätigen (dieselben
   Schritte wie bei der Registrierung, nur unter der Adresse der Bäckerei); mit Konto → anmelden.
4. Function `einladungAnnehmen`: in **einer Transaktion** Einladung prüfen (unbenutzt, nicht abgelaufen,
   aktuelle Epoche, bestätigte E-Mail **gleich der eingeladenen**), `mitglieder[uid] = rolle` setzen,
   `team/{uid}` (E-Mail, Rolle, seit) und `konten/{uid}` ergänzen, Einladung verbrauchen.
5. **Team-Liste** in der Verwaltung aus `baeckereien/{id}/team/` (nur Mitglieder lesen); Inhaber:in kann
   Rollen ändern und Mitglieder entfernen (Function `mitgliedEntfernen`, eine Transaktion: `mitglieder`,
   `team`, `konten`; danach greift die Sperre sofort, weil die Regeln das Dokument lesen, nicht ein Token).
6. Offene Einladungen zurückziehen; Entfernen erhöht die Epoche, damit alte Links der entfernten Person
   nicht mehr gehen.

Regeln: `einladungen/` und `team/` schreibt nur die Function; `mitglieder` ändert der Browser weiterhin nie.
Tests: doppeltes Einlösen, gleichzeitiges Einlösen, abgelaufen, falsche E-Mail, entfernte Person, letzte:r
Inhaber:in.

## 6d · Logo und Farbe

- **Firebase Storage** kommt dazu (`storage.rules`, Emulator, `VITE_FIREBASE_STORAGE_BUCKET`).
  Pfad `logos/{baeckereiId}/{zufall}.webp`; schreiben nur Inhaber:innen (Regel liest das Bäckerei-Dokument),
  höchstens 1 MB, nur `image/webp|png|jpeg`; lesen öffentlich. **Kein SVG** (kann Skripte enthalten).
- Der Browser verkleinert das Bild vor dem Hochladen auf höchstens 512 px und speichert es als WebP – das
  entfernt nebenbei Metadaten wie GPS aus Fotos. Danach schreibt er nur den **Pfad** ins Bäckerei-Dokument
  (`auftritt.logo`); die öffentliche URL baut die Spiegel-Function selbst aus Bucket und Pfad, damit nie eine
  fremde URL auf dem Zettel landet.
- **Akzentfarbe** `auftritt.farbe` (`#rrggbb`, Regel prüft das Format). Eine gemeinsame Funktion
  `kontrast()` in `src/shared/` prüft WCAG-Kontrast ≥ 4,5 gegen das Papier; das Formular warnt, und beim
  Veröffentlichen wird eine zu helle Farbe abgedunkelt.
- Wo es auftaucht: Kopf des Zettels (Logo statt Briefmarke, Briefmarke bleibt als Rahmen), Abgeben-Knopf,
  Klebestreifen, Stempel, Reiter; Bestell-, Abo- und Impressumsseite; E-Mails (Logo oben, Farbe für Links).
  Ohne Logo und Farbe bleibt alles wie heute.
- Altes Logo wird beim Ersetzen gelöscht (Function bzw. Storage-Regel für den eigenen Ordner).

## 6e · Adresse ändern

- Function `adresseAendern(neu)`, nur Inhaber:in, höchstens dreimal im Jahr. In einer Transaktion:
  neue `subdomains/{neu}` belegen, alte auf `{ weiterleitung: neu, bis: +12 Monate }` setzen, `slug` in
  Bäckerei, `konten` aller Mitglieder und (über den Spiegel) in der öffentlichen Seite ändern.
- Der Zettel unter der alten Adresse leitet **mit Pfad und Schlüssel** weiter
  (`alt.semmelpost.at/bestellung/…?k=…` → `neu.semmelpost.at/bestellung/…?k=…`), damit Flyer, Lesezeichen
  und Links in alten Bestell- und Abo-E-Mails weiter funktionieren. Bestellungen und Abos speichern den
  `slug`; neue E-Mails verwenden die neue Adresse.
- Während der Weiterleitung kann keine andere Bäckerei die alte Adresse belegen; danach gibt die regelmäßige
  Function sie frei.
- Hinweis in der Verwaltung: Anmeldungen gelten pro Adresse – nach dem Wechsel einmal neu anmelden.

## 6f · App-Symbol pro Bäckerei

- Beim Hochladen des Logos erzeugt der Browser zusätzlich ein quadratisches **App-Symbol** (512 px, PNG,
  Logo auf Papier, 56 % der Fläche – passt in die runden Masken von Android). Pfad in `auftritt.symbol`,
  der Spiegel veröffentlicht `symbolUrl`.
- **Manifest pro Bäckerei:** `api/manifest.ts` (Vercel Function, im Dev-Server als Middleware) liest
  `subdomains/` und `baeckereiSeiten/` über die Firestore-REST-Schnittstelle – ohne Anmeldung, also unter
  denselben Regeln wie der Browser – und liefert Name, Beschreibung, Startadresse und Symbol der Bäckerei.
  Die Seiten der Bäckerei verweisen darauf (`BaeckereiApp.tsx`), dazu `apple-touch-icon` und
  `apple-mobile-web-app-title` für iOS. Ohne Symbol oder bei Fehlern gibt es die Semmelpost-Symbole.

## Datenmodell (neu und geändert)

| Wo | Was | Schreibt |
|---|---|---|
| `baeckereien/{id}.kontakt` | Impressum und Kontakt | Inhaber:in (Regeln prüfen) |
| `baeckereien/{id}.auftritt` | `{ logo: pfad \| null, farbe: '#rrggbb' \| null, symbol?: pfad \| null }` | Inhaber:in (Regeln prüfen) |
| `baeckereien/{id}.mitglieder` | `{ uid: 'inhaber' \| 'mitarbeit' }` | Functions |
| `baeckereien/{id}/team/{uid}` | E-Mail, Rolle, seit | Functions |
| `einladungen/{hash}` | Bäckerei, E-Mail, Rolle, Ablauf, Epoche, benutzt | Functions |
| `konten/{uid}` | `{ baeckereien: { id: { slug, rolle } } }` | Functions |
| `subdomains/{alt}` | `{ weiterleitung, bis }` nach einem Wechsel | Function `adresseAendern` |
| `baeckereiSeiten/{id}` | zusätzlich `kontakt`, `logoUrl`, `symbolUrl`, `farbe` | Spiegel |
| Storage `logos/{id}/…` | Logo als WebP | Inhaber:in (Storage-Regeln) |

## Entscheidungen

1. **Rechte sind konfigurierbar – pro Teammitglied.** Rollen sind `inhaber` (alles) und `mitarbeit`; bei
   Mitarbeit hakt die Inhaberin die Bereiche an: `bestellungen` (Bestellungen und Abos sehen, Status,
   stornieren), `sortiment`, `lieferung`, `stammdaten` (inkl. Impressum und Benachrichtigung), `auftritt`
   (Logo, Farbe). Team und Adresse bleiben Inhaber:innen vorbehalten. Vorauswahl beim Einladen:
   `bestellungen`. Gespeichert in `baeckereien/{id}.rechte[uid]`, geprüft in `firestore.rules` (`hatRecht`)
   und `src/shared/rechte.ts`.
2. **Einladungen gelten nur für die eingeladene E-Mail-Adresse** (bestätigt).
3. **„Stammdaten ändern“ heißt beides:** Adresse (Subdomain) und Kontakt/Impressum.
4. **Alte Adresse:** 12 Monate Weiterleitung, so lange für niemand anderen frei.
