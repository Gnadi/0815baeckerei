# Plan: Vom Radlbäckerin-Mockup zur Frühstücks-SaaS

> Stand: November 2026 · Entwurf zur Abstimmung, noch nichts davon umgesetzt.
> Vorbild für Architektur und Regeln ist **0815memories (Kaydo)**.

## 1. Ziel

Eine Plattform, auf der **jede Bäckerei ihren eigenen Frühstücks-Lieferdienst** betreibt:

- `meine-baeckerei.<domain>` → der **Bestellzettel** dieser Bäckerei für ihre Kund:innen
- `meine-baeckerei.<domain>/verwaltung` → die **Verwaltung** (Login mit Firebase Auth)
- `<domain>` → Landingpage + „Bäckerei anlegen“

Neues Thema: **Frühstück vom Bäcker an die Haustür** – Gebäck, Gebäck-Abo, Frühstückspakete,
am Vorabend bestellt, morgens geliefert. Lastenrad, „Sonntagszettel“ und das Linzer Grätzl fallen weg.

## 2. Rebranding

| Bisher | Neu |
|---|---|
| Die Radlbäckerin · Linz | Plattformname offen (Vorschläge: *Frühstücksbote*, *Semmelpost*, *Vor der Tür*) |
| nur Sonntag, Bestellschluss Fr 20:00 | Liefertage und Bestellschluss **pro Bäckerei** einstellbar (z. B. Mo–So, Vorabend 18:00) |
| Lastenrad, Runde, „Radl unterwegs“ | neutral: „Wird gebacken“ → „Unterwegs“ → „Vor deiner Tür“ |
| feste Gassen in `produkte.ts` | Liefergebiet pro Bäckerei (PLZ / Straßenliste) |
| Archiv-Notizen, Spenden-Sackerl | optional pro Bäckerei (Feature-Schalter) |
| Radl-Icons | neues Plattform-Icon; Bäckereien laden Logo + Farbe hoch |

Die **Zettel-Optik** (Papier, Handschrift, Stempel, Abriss) bleibt als Standard-Design und ist das
Wiedererkennungsmerkmal. Pro Bäckerei: Name, Logo, Akzentfarbe, Begrüßungstext.
`Radl.tsx`, `Runde.tsx`, `Ofen.tsx` werden ersetzt bzw. verallgemeinert; die `Zeitmaschine` bleibt nur in der Demo.

## 3. Architektur (wie Kaydo)

```
Browser (React + Vite + TS, PWA)
 ├── Firebase Auth ───── Bäcker:innen: E-Mail/Passwort (bestätigte Adresse Pflicht)
 │                       Kund:innen: optional E-Mail-Link (passwortlos) oder Gast
 ├── Firestore ──────── alle Daten; firestore.rules entscheiden jeden Zugriff
 ├── Cloud Functions ── Bestellung annehmen, Slugs, Claims, E-Mails, Listen
 │   (v2, europe-west3)
 └── Vercel ─────────── Wildcard-Domain *.<domain>, Landing vorgerendert
```

Übernommen aus Kaydo:
- **Slug-Registry** `bakerySlugs/{slug}` – nur per Function geschrieben (Transaktion, eindeutig,
  reservierte Namen wie `www`, `admin`, `login`, `api` gesperrt). Vorlage: `functions/slugs.js`.
- **Subdomain-Erkennung** `getSubdomainSlug()` mit Fallback-Route `/b/<slug>` für localhost und
  Vercel-Previews. Vorlage: `src/utils/familySlug.js`.
- **Öffentlicher Spiegel** `bakeryPublic/{id}` (Name, Logo, Farbe, Liefertage, Gebiet, Sortiment)
  per Trigger aus einer Allowlist – der Shop braucht keinen Login, sieht aber nie interne Daten.
- **Custom Claims** `{ bakeryId, role: 'owner' | 'staff' }` per Trigger bei Änderung der Mitglieder
  (Vorlage: `adminClaims.js`), Einladungen für Mitarbeiter:innen (Vorlage: `membership.js`).
- **Firestore nur über `src/services/`**, Regeln-Tests mit Emulator, Demo-Bäckerei im Seed,
  Firebase nicht im Start-Bundle (Shop lädt schlank, Verwaltung lazy).
- Sicherheits-Header und `noindex` für Subdomains in `vercel.json`.

Bewusst **anders** als Kaydo:
- **Keine Client-Verschlüsselung** – die Bäckerei und die Functions müssen Bestellungen lesen
  (Backliste, E-Mails). Schutz über Regeln: Kund:innen-Adressen sieht nur die eigene Bäckerei.
- **Bestellungen nur über eine Function** (`placeOrder`), nie direkt vom Browser: Preise, Kontingente,
  Bestellschluss und Liefergebiet werden serverseitig geprüft, Kontingent in einer Transaktion gezählt.
- TypeScript bleibt. Die Datums-/Preislogik (`src/lib/logik.ts`, `woche.ts`) wird konfigurierbar und
  in ein gemeinsames Modul gezogen, das Browser **und** Functions nutzen.

## 4. Datenmodell (Firestore)

| Collection | Inhalt | Schreibt |
|---|---|---|
| `bakeries/{id}` | Name, Slug, Mitglieder (`memberUids`, Rollen), Einstellungen: Liefertage, Bestellschluss, Zeitfenster, Liefergebühr, Gratis-ab, Kapazität, Zahlarten, Branding | Owner |
| `bakeries/{id}/products/{pid}` | Name, Beschreibung, Preis, Kontingent pro Tag, **Allergene**, Bild, aktiv, Sortierung | Owner/Staff |
| `bakeryPublic/{id}` | öffentlicher Spiegel (Allowlist) | Function |
| `bakerySlugs/{slug}` | `{ bakeryId }` | Function |
| `orders/{oid}` | `bakeryId`, Liefertag, Positionen (mit Preis zum Bestellzeitpunkt), Adresse, Zeitfenster, Zahlart, Status, Kund:in | Function (anlegen), Bäckerei (Status) |
| `subscriptions/{sid}` | Abo: Korb, Wochentage, pausiert bis | Kund:in / Function |
| `capacity/{bakeryId_datum}` | Zähler pro Liefertag und Produkt | Function |
| `customers/{uid}` | Name, Adresse(n), letzte Bestellung („wie letztes Mal“) | Kund:in selbst |

## 5. Funktionen

### Kund:innen (Subdomain der Bäckerei)
- Bestellzettel mit Sortiment, Kontingent („nur noch 3“), Countdown bis Bestellschluss
- Liefertag wählen (nächste mögliche Tage), Zeitfenster, Adresse mit Gebietsprüfung
- „Wie letztes Mal“, **Frühstücks-Abo** (z. B. jeden Sa+So, pausierbar bis Bestellschluss)
- Bestätigung per E-Mail + Abriss-Zettel mit Kalendereintrag (gibt es schon)
- PWA pro Bäckerei installierbar (Manifest dynamisch mit Name/Icon der Bäckerei)

### Bäckerei (Verwaltung)
- Registrierung: Konto → E-Mail bestätigen → Bäckerei + Subdomain anlegen
- Stammdaten & Branding, Liefertage, Bestellschluss, Zeitfenster, Gebiet, Gebühren
- Sortiment pflegen (inkl. Allergene – Pflicht laut LMIV)
- Bestellungen des Tages, Status ändern, stornieren
- **Backliste** (Summe pro Produkt), **Packliste** (ein Zettel pro Sackerl), **Tourliste** nach Zeitfenster/Straße – druckbar
- Abos und Kund:innen ansehen, Mitarbeiter:innen einladen

### Plattform (Hauptdomain)
- Landingpage für Bäckereien (vorgerendert), Demo-Bäckerei, Impressum/Datenschutz/AGB

## 6. Umsetzung in Phasen

| Phase | Inhalt | Ergebnis |
|---|---|---|
| **0 · Fundament** | Rebranding, Firebase-Projekt + Emulatoren, Seed mit Demo-Bäckerei, Ordnerstruktur `services/`, Router (Landing / Shop / Verwaltung), Subdomain-Erkennung, Vercel-Wildcard | App läuft lokal gegen Emulator |
| **1 · Mandanten & Login** | Registrierung Bäckerei, Slug-Registry, Claims, `bakeryPublic`-Spiegel, Regeln + Regeln-Tests | Bäckerei anlegen, unter eigener Subdomain erreichbar |
| **2 · Sortiment & Einstellungen** | Verwaltung für Produkte, Liefertage, Gebiet, Branding; Zettel liest alles aus Firestore statt `produkte.ts` | Jede Bäckerei hat ihren eigenen Zettel |
| **3 · Bestellen** | `placeOrder`-Function, Kontingente, Bestätigungs-E-Mail, Bestellübersicht für die Bäckerei | Echte Bestellungen |
| **4 · Betrieb** | Back-, Pack-, Tourliste, Druckansichten, Erinnerung am Vorabend | Bäckerei kann damit arbeiten |
| **5 · Kundenkonto & Abo** | E-Mail-Link-Login, „wie letztes Mal“, Abos, Pausieren | Stammkundschaft |
| **6 · Geld** | Online-Zahlung (Stripe Connect, Geld direkt an die Bäckerei), später Abo-Gebühr der Plattform für Bäckereien | Bezahlmodell |

Jede Phase endet mit Lint, Tests (Vitest + Regeln-Tests) und Build, wie in Kaydo.

## 7. Offene Entscheidungen

1. **Name und Domain** der Plattform (z. B. `*.fruehstuecksbote.at`)?
2. **Kundenkonto**: Gast-Bestellung erlauben oder Login Pflicht? (Vorschlag: Gast erlaubt, Konto für Abo)
3. **Zahlung** zum Start: nur bar/bei Lieferung/Überweisung, oder gleich online?
4. **Geschäftsmodell** für Bäckereien: monatliche Gebühr, Provision pro Bestellung, vorerst gratis?
5. **Sprache**: nur Deutsch (de-AT) oder gleich i18n wie in Kaydo?
6. Bestehendes `docs/KONZEPT.md` (Business Plan Radlbäckerin) archivieren oder durch ein neues Plattform-Konzept ersetzen?
