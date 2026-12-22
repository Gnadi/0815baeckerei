# Review vor dem Kundenrollout

> Stand: 29. November 2026, Branch `ccr-f8185863-skziu1`. Ergänzt [NAECHSTE-SCHRITTE.md](NAECHSTE-SCHRITTE.md)
> um das Ergebnis des abschließenden Reviews. Rechtliche Punkte sind keine Rechtsberatung.

## Was geprüft wurde

- **Kompletter Durchlauf einer neuen Bäckerei** im Browser gegen die Emulatoren: Startseite → Adresse prüfen →
  Konto anlegen → E-Mail bestätigen → Bäckerei anlegen (vorausgefüllt) → leerer Zettel („richten uns ein“) →
  Verwaltung: Sortiment, Liefergebiet, Impressum → Bereitschaft „alles da“ → erste Bestellung → Bestätigung an
  die Kundin (Antwortadresse der Bäckerei, Link auf die Bäckerei-Adresse) und Nachricht an die Bäckerei →
  Bestellung in der Verwaltung → Storno über den Link. Alles bestanden.
- **Alle automatischen Prüfungen:** 82 Unit-Tests, 110 Emulator-Tests (Regeln, Functions, Löschfristen), Build mit
  Vorrendern und CSP, Functions-Build. In der CI laufen zusätzlich die zwei Storage-Tests, die in der Sandbox
  übersprungen werden.
- Frühere Reviews: Security (Drossel, App Check, CSP/HSTS, CSV-Injection) und Performance – siehe Git-Verlauf.

## In diesem Review behoben

| Fund | Folge | Behoben in |
|---|---|---|
| Der Zettel rechnete mit der Uhr des Geräts, der Server mit Wiener Zeit | Handys auf anderer Zeitzone sahen falsche Liefertage und Fristen; der Server lehnte ab | `7e23b16` |
| Kalendereintrag ohne Zeitzone und ohne `DTSTAMP` | Outlook lehnt solche Termine ab, andere legten sie in die Zeitzone des Geräts | `7e23b16` |
| Kundendaten wurden nie gelöscht | DSGVO: Speicherbegrenzung | Löschfristen in `regelmaessig` (Bestellungen 13 Monate, gekündigte Abos 3 Monate, Einladungen und verschickte E-Mails 30 Tage) |
| Semmelpost hatte kein Impressum und keine Datenschutzerklärung | Pflicht (ECG, MedienG, DSGVO) | `/impressum`, `/datenschutz` (auch unter jeder Bäckerei-Adresse), Links im Fuß |

## Blocker – brauchen eure Entscheidung oder Angaben

1. **Betreiberangaben** in Vercel setzen: `VITE_BETREIBER_NAME`, `_ANSCHRIFT`, `_EMAIL` (Pflicht), `_UID`,
   `_FIRMENBUCH`, `_BEHOERDE` (falls vorhanden), `VITE_MAILDIENST`. Ohne sie zeigen Impressum und Datenschutz einen
   Hinweis, und der Build warnt.
2. **Datenschutzerklärung juristisch prüfen lassen** (`src/locales/*/recht.json`). Sie beschreibt, was der Code
   tatsächlich tut. Ob Formulierung, Rechtsgrundlagen und die Angaben zu Drittlandübermittlungen (Vercel, der
   SMTP-Dienst) so passen, kann nur eine Fachperson sagen.
3. **Nutzungsbedingungen und Auftragsverarbeitungsvertrag** stehen als Entwurf unter `/nutzungsbedingungen` und
   `/auftragsverarbeitung`. Beim Anlegen einer Bäckerei muss man zustimmen; gespeichert wird die Fassung
   (`RECHTSTEXTE_VERSION`). Was umgesetzt ist und warum: [RECHT.md](RECHT.md). **Juristisch prüfen lassen**,
   zusammen mit der Datenschutzerklärung.
4. **Löschfristen:** 13 Monate für Bestellungen bleiben vorerst (Entscheidung vom 19. Dezember 2026). Andere Werte nur in
   `src/shared/fristen.ts` – von dort nehmen sie die Functions und der Text der Datenschutzerklärung.
5. ~~Löschanfragen~~ – erledigt: Bäckereien und Konten lassen sich in der Verwaltung selbst löschen
   (`functions/src/loeschen.ts`).

## Einrichtung des echten Projekts (Checkliste)

- [ ] Firebase-Projekt in `europe-west3` (in `.firebaserc` schon als `produktion` eingetragen; Standard bleibt `demo-semmelpost`).
- [ ] `npm run deploy:backend` (prüft die Konfiguration, verlangt einen committeten Stand und die Projekt-ID als Bestätigung, lässt die Tests laufen und deployt Regeln, Indexe samt TTL, Storage und Functions); beim ersten Deploy der Storage-Regeln den Zugriff auf Firestore erlauben. Ablauf und Zurückrollen: [BETRIEB.md](BETRIEB.md).
- [ ] `scripts/projekt-einrichten.sh`: Point-in-Time-Recovery, tägliche Sicherung, Log-Metriken, Alarm, Budget (die TTL auf `drossel.ablauf` kommt mit dem Deploy).
- [ ] Authentication: E-Mail/Passwort und Google als Anmeldemethoden, Schutz vor E-Mail-Aufzählung, Passwort-Richtlinie, autorisierte Domain `semmelpost.at`, deutsche Vorlagen.
- [ ] API-Schlüssel im Browser auf `semmelpost.at` und `*.semmelpost.at` beschränken (`api/manifest` liest ohne Schlüssel und ist davon nicht betroffen).
- [ ] **E-Mail-Versand** (Function `mailVersenden`, Secret `BREVO_SMTP_KEY`, `BREVO_SMTP_LOGIN` in `functions/.env.<projekt-id>`); SPF, DKIM und DMARC für die Absenderdomain; **Öffnungs- und Klick-Tracking bei Brevo ausschalten**. Tarif nach Tageslimit wählen (siehe [BETRIEB.md](BETRIEB.md), E-Mail-Kontingent).
- [ ] **App Check** mit reCAPTCHA Enterprise; `VITE_RECAPTCHA_ENTERPRISE_KEY` setzen. Die Functions verlangen App Check standardmäßig – nur für Functions erzwingen, nicht für Firestore.
- [ ] Cloud Scheduler aktiv (für `regelmaessig`). In Vercel die CI-Prüfung als erforderlich eintragen und einen Alarm auf `quelle: browser` (Abstürze, `api/fehler`).
- [ ] Vercel: Domain `semmelpost.at` plus Wildcard `*.semmelpost.at` (Vercel-Nameserver), alle `VITE_*`-Variablen (auch für `api/manifest`).
- [ ] **Ein echter Probelauf im Testprojekt**: Logo über die Oberfläche hochladen, Trigger `seiteSpiegeln`, eine Erinnerungs-E-Mail am Vorabend, App-Symbol beim Installieren auf Android und iOS. Diese Teile ließen sich in der Sandbox nur ersatzweise prüfen.
- [ ] Eine Pilot-Bäckerei vor dem breiten Rollout.

## Bekannte Grenzen (kein Blocker)

- ~~Keine Schließtage oder Betriebsurlaub~~ – erledigt (siehe NAECHSTE-SCHRITTE.md).
- Die Drossel zählt je IP-Adresse; ein Haushalt hinter einer gemeinsamen Adresse kann nach 20 Bestellungen in einer Stunde nicht mehr bestellen. Für Bäckereikundschaft unkritisch.
- Weitere technische Schulden: [NAECHSTE-SCHRITTE.md](NAECHSTE-SCHRITTE.md), Abschnitt 3.
