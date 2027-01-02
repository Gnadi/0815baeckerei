# Nächste Schritte nach Phase 6

> Stand: November 2026. Das Ergebnis des Reviews vor dem Rollout steht in [ROLLOUT-REVIEW.md](ROLLOUT-REVIEW.md).
> Phase 0–6 sind umgesetzt ([PLAN-SAAS.md](PLAN-SAAS.md), [PLAN-PHASE6.md](PLAN-PHASE6.md)).
> Hier steht, was vor dem Start und danach noch ansteht – aus einer Recherche zu Recht und Betrieb und aus dem
> Security- und Performance-Review. Rechtliche Punkte sind **keine Rechtsberatung**; sie zeigen, wo eine
> Fachstelle (WKO, Datenschutzbehörde, Anwält:in) gefragt werden sollte.

## 1. Vor dem Start (muss)

### Recht und Datenschutz

| Punkt | Warum | Wer |
|---|---|---|
| **Auftragsverarbeitungsvertrag (AVV)** zwischen Semmelpost und jeder Bäckerei | Die Bäckerei ist Verantwortliche für die Daten ihrer Kundschaft, Semmelpost verarbeitet sie in ihrem Auftrag. Nach Art. 28 DSGVO braucht es dafür einen Vertrag mit Mindestinhalt (Weisungen, Unterauftragsverarbeiter wie Google/Firebase und der SMTP-Dienst, Löschung, Kontrollrechte). Beim Registrieren zustimmen lassen. | Semmelpost (Vorlage prüfen lassen) |
| **Datenschutzerklärung** für Kund:innen auf jedem Zettel, für Bäckereien auf der Plattform – ✅ Seite steht (`/datenschutz`), Text juristisch prüfen | Informationspflicht Art. 13 DSGVO; Firebase-Dienste (Region europe-west3), E-Mail-Versand, App Check/reCAPTCHA nennen. | Semmelpost, Bäckerei ergänzt Kontakt |
| **Löschfristen** für Bestellungen und Abos – ✅ umgesetzt (`functions/src/aufraeumen.ts`, Werte in `src/shared/fristen.ts`) | Bestellungen werden 13 Monate nach dem Liefertag gelöscht, gekündigte Abos nach 3 Monaten – ein Schritt der Function `regelmaessig`. 13 Monate gelten vorerst; Aufbewahrungspflichten der Bäckerei liegen in ihrer Kasse, nicht hier. | Werte vor dem Start bestätigen |
| **Allergene vor der Bestellung** | Beim Verkauf im Fernabsatz müssen die Pflichtangaben, darunter die Allergene, vor Abschluss des Kaufs vorliegen (Art. 14 LMIV). Der Zettel zeigt die Buchstaben je Gebäck samt Legende – das passt. Für lose Backwaren regelt Österreich die Allergeninformation in einer eigenen Verordnung; ob dort für den Online-Verkauf etwas anderes gilt, bei der WKO klären. | Klären; Bäckereien in der Verwaltung darauf hinweisen |
| **Beleg an der Tür** | Bezahlt wird bar oder mit Karte an der Tür. Die Registrierkassen- und Belegerteilungspflicht (§§ 131b, 132a BAO) trifft die Bäckerei; die Ausnahmen (z. B. für mobilen Verkauf) stehen im Erlass des BMF. Semmelpost stellt keine Belege aus – ein Hinweis in der Verwaltung und in den Nutzungsbedingungen reicht. | Hinweis einbauen, Bäckerei klärt mit Steuerberatung |
| **Nutzungsbedingungen** für Bäckereien | Kostenlos, ohne Gewähr für Verfügbarkeit, Pflichten der Bäckerei (Impressum, Allergene, Belege). | Semmelpost |

### Einrichtung des Firebase-Projekts

Steht ausführlicher in der [README](../README.md) („Sicherheit und Missbrauch“, „E-Mails“, „Logos“):

1. **App Check** mit reCAPTCHA Enterprise, dann `APP_CHECK_PFLICHT=true` – nur für die Functions erzwingen.
2. **TTL-Richtlinie** auf `drossel.ablauf`.
3. **Authentication:** Anbieter E-Mail/Passwort und Google einschalten, Schutz vor E-Mail-Aufzählung, Passwort-Richtlinie; Vorlagen der Auth-E-Mails auf Deutsch.
4. **E-Mail-Versand** über Brevo (Function `mailVersenden`, Secret `BREVO_SMTP_KEY`, siehe README); für die Absenderdomain **SPF, DKIM und DMARC** einrichten – große Postfächer
   (Gmail, Yahoo) nehmen sonst E-Mails nur noch als Spam oder gar nicht an.
5. **Budget mit Warnung** und **Point-in-Time-Recovery** bzw. tägliche Sicherung für Firestore.
6. **Vercel:** Wildcard-Domain `*.semmelpost.at` (Vercel-Nameserver), Umgebungsvariablen `VITE_FIREBASE_*` auch für
   die Function `api/manifest`.
7. Ein **echter Durchlauf** gegen ein Testprojekt: Logo über die Oberfläche hochladen (die Storage-Regeln mit
   `firestore.get` sind in der Cloud-Sandbox nicht prüfbar, siehe „Bekannte Stolperstelle“ in AGENTS.md),
   Firestore-Trigger `seiteSpiegeln`, geplante Function `regelmaessig`.

## 2. Bald nach dem Start (sollte)

- ✅ **Schließtage und Betriebsurlaub.** Zeiträume unter „Lieferung“ (`einstellungen.geschlossen`), österreichische
  Feiertage an Liefertagen werden vorgeschlagen (`src/shared/feiertage.ts`). Der Zettel überspringt sie und nennt sie
  unter „Hierhin liefern wir“; Abos fallen an diesen Tagen mit E-Mail aus. Bestellungen, die es vorher schon gab,
  storniert die Bäckerei selbst.
- ✅ **Bestellungen für Telefon- und Ladenkundschaft** (Function `bestellungEintragen`, `functions/src/eintragen.ts`):
  dieselben Grenzen wie auf dem Zettel, aber bis zum Backbeginn und ohne Pflicht-E-Mail. Ohne E-Mail geht keine Post
  raus (`verschicke` in `functions/src/mail.ts`). Abos verwaltet die Bäckerei unter „Abos“ (Function `aboVerwalten`).
- ✅ **Sortiment-Vorlage** (`src/shared/sortimentVorlage.ts`): Grundsortiment zum Ankreuzen, landet pausiert, weil
  die Allergene am Rezept der Bäckerei hängen.
- ✅ **Werbung zum Ausdrucken** mit QR-Code zum Zettel (Reiter „Werbung“: Flyer 4 × A6, Aushang A4, Plakat A3, Karten; Anlässe
  wie Abo oder Betriebsurlaub). Weiter: `docs/PLAN-WERBUNG.md`.
- **Hinweise in der Verwaltung** zu Allergenen und Belegpflicht (siehe oben), am besten in der Bereitschafts-Liste.
- **Fehlerüberwachung:** Logs der Functions mit Alarm bei Fehlern (Cloud Logging, Error Reporting); im Browser
  ein einfacher Fehler-Endpunkt oder Sentry – dann aber in die CSP (`scripts/csp.mjs`) eintragen.
- **CI** läuft mit `.github/workflows/pruefen.yml` (Unit-Tests, Build, Emulator-Tests). Als Nächstes die
  Browser-Durchläufe aus der Entwicklung als Playwright-Tests ins Repository holen.

## 3. Technische Schulden aus den Reviews (kann)

| Punkt | Aufwand | Nutzen |
|---|---|---|
| `domMax` → `domAnimation` in Motion: Das große Paket wird nur für die gleitende Reiter-Markierung (`layoutId`) gebraucht. Mit einer CSS-Animation dafür spart der Zettel ~40 KB JS. | klein | mittel |
| Zwei Firestore-Abfragen nacheinander beim Öffnen des Zettels (`subdomains/` → `baeckereiSeiten/`). Der Spiegel könnte zusätzlich eine Kopie unter der Adresse schreiben; beim Adresswechsel müsste sie mitziehen. | mittel | mittel (mobil ~100–200 ms) |
| Die regelmäßige Function liest alle laufenden Abos alle 15 Minuten. Ab einigen tausend Abos: Feld `naechsterTag` speichern und nur fällige abfragen. | mittel | erst bei Wachstum |
| Storage hat kein Mengenlimit je Bäckerei; verwaiste Logos (Abbruch zwischen Hochladen und Speichern) bleiben liegen. Aufräumen in `regelmaessig` (Dateien, die in keinem `auftritt` stehen). | klein | klein |
| Die Drossel zählt je IP-Adresse; IPv6-Adressen wechseln leicht. Besser je /64-Präfix zählen. App Check ist der eigentliche Schutz. | klein | klein |

## 4. Produkt (Ideen)

Aus der Marktanalyse (November 2026), als Nächstes sinnvoll: Abholung im Geschäft oder an Abholstellen,
eine Monatsabrechnung für Stammkundschaft (offen: passt das Modell?), eine „Geliefert“-Meldung und eine
Wochenübersicht mit Abo-Vorschau für die Backmenge.

- ✅ Übersicht und Auswertung für die Bäckerei – Konzept in [AUSWERTUNG.md](AUSWERTUNG.md).
- ✅ „Wieder bestellen“ in der Bestätigungs-E-Mail (`?wieder=<id>&k=<schlüssel>`, der Zettel holt die Bestellung über `bestellungAnsehen`).
- Vor dem Start: den Index `bestellungen (baeckereiId, liefertag)` aus `firestore.indexes.json` deployen, sonst schlagen Übersicht und Auswertung fehl.
- Der nächste Deploy braucht eine bestimmte Reihenfolge: Checkliste in [BETRIEB.md](BETRIEB.md).
- Gutscheine oder Stammkunden-Rabatt – nur, wenn es ohne Online-Zahlung bleibt.
- ✅ Mehrere Touren je Tag mit eigener Ladeliste, fester Straßenreihenfolge und einer Fahransicht fürs Handy
  (`src/lib/touren.ts`, `src/verwaltung/Fahrt.tsx`).
- ✅ Route automatisch berechnet, kostenlos und ohne Kartendienst: Lage der Adressen aus dem Österreichischen Adressregister
  (`public/adressen/`, `src/lib/adressregister.ts`), Reihenfolge in `src/lib/route.ts`. Gerechnet wird mit Luftlinie; Wege über
  das echte Straßennetz bräuchten einen Routing-Dienst. Nur Österreich – für andere Länder bräuchte es deren Register.
- Entschieden: **kein Foto als Zustellnachweis.** An der Tür wird kassiert, und Bilder von Haustüren wären personenbezogene Daten.

## Quellen

- LMIV im Fernabsatz, Allergene vor Vertragsschluss: [IT-Recht Kanzlei – Lebensmittel online richtig kennzeichnen](https://www.it-recht-kanzlei.de/lebensmittel-online-richtig-kennzeichnen.html),
  [IT-Recht Kanzlei – Allergenkennzeichnung](https://www.it-recht-kanzlei.de/allergenkennzeichnung-lebensmittel.html),
  [WKO – Lebensmittelkennzeichnung](https://www.wko.at/oe/handel/lebensmittelhandel/lebensmittelkennzeichnung.pdf)
- Auftragsverarbeitung: [e-recht24 – Auftragsverarbeitung nach DSGVO](https://www.e-recht24.de/artikel/datenschutz/10807-auftragsverarbeitung-dsgvo-fuer-webseitenbetreiber.html),
  [ULD – Praxisreihe Auftragsverarbeitung](https://www.datenschutzzentrum.de/uploads/praxisreihe/PR3_Auftragsverarbeitung_2024.pdf),
  [IT-Recht Kanzlei – AV-Vertrag](https://www.it-recht-kanzlei.de/av-vertrag-datendrittverarbeitung.html)
- Registrierkasse und Belegerteilung: [BMF Findok – Erlass zur Registrierkassen- und Belegerteilungspflicht](https://findok.bmf.gv.at/findok/iwg/84/84065/84065.1.pdf),
  [WKO Lebensmittelgewerbe – Unternehmerrecht](https://www.wko.at/gewerbe-handwerk/lebensmittelgewerbe/unternehmerrecht)
