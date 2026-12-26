#!/usr/bin/env bash
# Einmalige Einrichtung des echten Projekts: Sicherung, Point-in-Time-Recovery, Log-Metriken, Alarm, Budget.
# Was hier steht, lässt sich nicht deployen (firebase.json kennt es nicht). Nur von Hand ausführen, nach dem
# ersten `npm run deploy:backend`, mit angemeldetem gcloud. Siehe docs/BETRIEB.md.
#   scripts/projekt-einrichten.sh <projekt-id> <billing-konto> <benachrichtigungskanal>
# Den Kanal (E-Mail) vorher anlegen: gcloud beta monitoring channels create --type=email --channel-labels=email_address=…
set -euo pipefail

PROJEKT="${1:?Projekt-ID fehlt}"
KONTO="${2:?Billing-Konto fehlt (gcloud billing accounts list)}"
KANAL="${3:?Benachrichtigungskanal fehlt (projects/…/notificationChannels/…)}"
case "$PROJEKT" in demo-*) echo "Nur für das echte Projekt." >&2; exit 1 ;; esac
read -r -p "Projekt $PROJEKT einrichten? Projekt-ID zum Bestätigen eintippen: " ANTWORT
[ "$ANTWORT" = "$PROJEKT" ] || { echo "Abgebrochen." >&2; exit 1; }

# Wiederherstellen auf jede Minute der letzten 7 Tage, dazu eine tägliche Sicherung, die 14 Tage bleibt.
gcloud firestore databases update --database='(default)' --enable-pitr --project="$PROJEKT"
gcloud firestore backups schedules create --database='(default)' --recurrence=daily --retention=14d --project="$PROJEKT"

# Log-Metriken: Fehler der Functions (auch die strukturierten aus functions/src/protokoll.ts) und Abstürze
# im Browser (api/fehler.ts loggt bei Vercel – dort einen eigenen Log-Drain oder Alarm einrichten).
gcloud logging metrics create semmelpost_fehler --project="$PROJEKT" \
  --description='Fehler in den Cloud Functions' \
  --log-filter='resource.type="cloud_run_revision" AND severity>=ERROR'
gcloud logging metrics create semmelpost_mail_verloren --project="$PROJEKT" \
  --description='E-Mails, die endgültig nicht verschickt wurden' \
  --log-filter='resource.type="cloud_run_revision" AND jsonPayload.ergebnis=("aufgegeben" OR "ungueltig")'

DATEI="$(mktemp)"
trap 'rm -f "$DATEI"' EXIT
cat > "$DATEI" <<JSON
{
  "displayName": "Semmelpost: Fehler in den Functions",
  "combiner": "OR",
  "conditions": [{
    "displayName": "Mindestens ein Fehler in 5 Minuten",
    "conditionThreshold": {
      "filter": "metric.type=\"logging.googleapis.com/user/semmelpost_fehler\" AND resource.type=\"cloud_run_revision\"",
      "comparison": "COMPARISON_GT", "thresholdValue": 0, "duration": "0s",
      "aggregations": [{ "alignmentPeriod": "300s", "perSeriesAligner": "ALIGN_SUM" }]
    }
  }, {
    "displayName": "E-Mail endgültig verloren",
    "conditionThreshold": {
      "filter": "metric.type=\"logging.googleapis.com/user/semmelpost_mail_verloren\" AND resource.type=\"cloud_run_revision\"",
      "comparison": "COMPARISON_GT", "thresholdValue": 0, "duration": "0s",
      "aggregations": [{ "alignmentPeriod": "300s", "perSeriesAligner": "ALIGN_SUM" }]
    }
  }],
  "notificationChannels": ["$KANAL"]
}
JSON
gcloud alpha monitoring policies create --policy-from-file="$DATEI" --project="$PROJEKT"

# Budget mit Warnung bei 50 und 90 Prozent – gegen Kostenangriffe und Fehler in Schleifen.
gcloud billing budgets create --billing-account="$KONTO" --display-name="Semmelpost $PROJEKT" \
  --budget-amount=25EUR --filter-projects="projects/$PROJEKT" \
  --threshold-rule=percent=0.5 --threshold-rule=percent=0.9

echo "Fertig. TTL auf drossel.ablauf kommt mit dem Deploy (firestore.indexes.json)."
