# Betrieb: Deploy, Überwachung, Sicherung, Migrationen

Was im echten Projekt einmal eingerichtet wird und was im Ernstfall zu tun ist. Ergänzt die Checkliste in
[ROLLOUT-REVIEW.md](ROLLOUT-REVIEW.md). Nichts davon läuft in der Sandbox oder gegen ein echtes Projekt, solange
es niemand von Hand anstößt.

## Deploy

1. **Erst das Backend, dann das Frontend.** `npm run deploy:backend` prüft die Konfiguration
   (`scripts/vor-deploy.mjs`), verlangt einen sauberen Arbeitsstand und die Projekt-ID als Bestätigung, lässt
   `npm test` und `npm run test:emulator` laufen und deployt dann Regeln, Indexe (samt TTL), Storage und Functions.
   Ohne Terminal (etwa in einem Skript) braucht es `DEPLOY_BESTAETIGT=<projekt-id>`.
2. Danach das Frontend auf Vercel aus demselben Commit. Ein Frontend, das eine neue Callable oder ein neues Feld
   nutzt, darf nicht vor dem Backend live gehen. In Vercel unter *Settings → Git* die Prüfung „pruefen“ der CI als
   erforderlich eintragen, damit kein roter Stand ausgeliefert wird.
3. Beim Produktions-Deployment auf Vercel bricht der Build ab, wenn eine `VITE_FIREBASE_*`-Variable fehlt
   (`vite.config.ts`, `pruefeProduktion`). Vorschauen bauen auch ohne sie, dort gehen dann nur Bestellen und Verwaltung nicht.

**Zurückrollen:** Frontend in Vercel per *Instant Rollback* auf den vorigen Deploy. Backend: den vorigen Commit
auschecken und `npm run deploy:backend` – Regeln und Functions sind dann wieder auf dem alten Stand. Daten, die
eine neue Version schon geschrieben hat, bleiben; deshalb neue Felder immer so einführen, dass die alte Version
sie ignoriert (siehe Migrationen).

## Überwachung

- Einmalig `scripts/projekt-einrichten.sh <projekt-id> <billing-konto> <kanal>`: Log-Metriken
  `semmelpost_fehler` (jeder ERROR der Functions) und `semmelpost_mail_verloren` (E-Mail endgültig nicht
  verschickt), eine Alarm-Richtlinie mit E-Mail und ein Budget mit Warnung bei 50 und 90 %.
- Die Functions loggen Fehler mit Stacktrace (`logger.error(new Error(…))` in `index.ts`, `meldeFehler` in
  `protokoll.ts` für die Module) – so erscheinen sie auch in Error Reporting.
- Abstürze im Browser fängt `src/components/Fehlergrenze.tsx` und meldet sie an `/api/fehler`; sie stehen im Log
  von Vercel (`quelle: browser`). Dort unter *Observability* einen Alarm oder einen Log-Drain einrichten.
- Nach dem ersten Deploy in Cloud Run nachsehen, ob `cpu: 1` und `concurrency: 40` (`setGlobalOptions`) greifen.
- **Belegung als Engpass:** Jede Bestellung, Änderung und Abo-Ausführung schreibt `belegung/{bäckerei}_{tag}` in
  ihrer Transaktion; Firestore verträgt dauerhaft etwa einen Schreibvorgang je Sekunde und Dokument. Für eine
  Bäckerei reicht das weit. In Cloud Monitoring die Latenz von `bestellen` und ABORTED-Fehler beobachten; erst wenn
  sie bei Ansturm (etwa nach einem Instagram-Beitrag) steigen, den Zähler aufteilen.
- **E-Mail-Kontingent:** Pro Bestellung entstehen zwei bis drei E-Mails (Bestätigung, Nachricht an die Bäckerei,
  Erinnerung), dazu Abo-Mails. Der kostenlose Brevo-Tarif hat ein Tageslimit (Stand 2026: 300). Vor dem Start
  einen Tarif wählen, der zur erwarteten Zahl der Bestellungen passt; der Alarm `semmelpost_mail_verloren` meldet,
  wenn E-Mails endgültig liegen bleiben.

## Sicherung und Wiederherstellung

- Point-in-Time-Recovery (7 Tage, minutengenau) und eine tägliche Sicherung (14 Tage) richtet
  `scripts/projekt-einrichten.sh` ein.
- **Wiederherstellen** geht nie in die laufende Datenbank, sondern in eine neue:
  `gcloud firestore databases restore --source-backup=<backup> --destination-database=wiederhergestellt`
  (Sicherung) oder `gcloud firestore databases clone --source-database='(default)' --snapshot-time=<zeit>
  --destination-database=wiederhergestellt` (PITR). Daraus die betroffenen Dokumente mit einem Admin-Skript
  zurückkopieren und die Hilfsdatenbank danach löschen.
- Einmal im Quartal probehalber wiederherstellen und das Ergebnis hier mit Datum eintragen.
- Storage (Logos, Fotos) hat keine Sicherung: Logos lassen sich neu hochladen, Fotos sind Material der Bäckerei.

## Migrationen

Die Regeln prüfen ganze Dokumente. Ein neues Pflichtfeld macht alte Dokumente für Updates aus dem Browser
unbrauchbar. Deshalb:

1. Neue Felder zuerst **optional** einführen – in `firestore.rules`, in den Prüfungen (`src/shared/pruefen.ts`,
   `services/pruefe*.ts`) und mit einem Standardwert beim Lesen. So läuft die alte und die neue Version nebeneinander.
2. Bestehende Dokumente mit einem einmaligen Skript nachziehen: Admin SDK, Firestore als Parameter wie die
   Module in `functions/src/`, mit Test in `tests/emulator/`, in Stapeln von höchstens 400 Schreibvorgängen.
3. Erst wenn alle Dokumente das Feld haben, darf es Pflicht werden.

Eine Versionsnummer an jedem Dokument gibt es bewusst nicht: Ob ein Feld fehlt, findet eine Abfrage auch so,
und jede Schreibstelle müsste sie sonst mitführen.

## Abhängigkeiten

Dependabot (`.github/dependabot.yml`) schlägt wöchentlich Updates für beide npm-Verzeichnisse und für die
GitHub Actions vor. Updates nur mit grüner CI übernehmen; bei `firebase-functions` und `firebase-admin` zusätzlich
den Emulator-Test laufen lassen.

Die `overrides` in `package.json` heben drei transitive Pakete auf Fassungen mit Sicherheitskorrekturen:
`@grpc/grpc-js` (über firebase-admin), `uuid` und `glob` in `workbox-build`. Sobald die direkten Abhängigkeiten
selbst gepatchte Fassungen verlangen, können sie weg (`npm ls <paket>` zeigt es). Was `npm audit` danach noch
meldet (Stand Dezember 2026, mit `firebase-tools` 16: `glob` und `minimatch`), steckt in `firebase-tools`, einem
reinen Entwicklungswerkzeug, das weder in den Browser noch in die Functions kommt.

`@types/node` bleibt auf der Hauptversion von Node, mit der Browser-Build und Functions laufen (`.nvmrc`, `engines`,
derzeit 24); Dependabot schlägt dafür keine neuen Hauptversionen vor. Beim Wechsel der Node-Version von Hand mitziehen.
