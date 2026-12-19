// Prüft vor `npm run deploy:backend`, ob die Konfiguration des echten Projekts vollständig ist.
// Die Werte stehen in functions/.env.<projekt-id> oder functions/.env.<alias> (nicht im Repository,
// siehe .gitignore). Fehlt die Datei – etwa auf einem frischen Checkout oder einem anderen Rechner –,
// würden die Functions mit Standardwerten deployt: ohne SMTP-Login, also ohne E-Mails. Lieber hier abbrechen.
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const wurzel = join(dirname(fileURLToPath(import.meta.url)), '..')
const alias = process.argv[2] ?? 'produktion'
const projekte = JSON.parse(readFileSync(join(wurzel, '.firebaserc'), 'utf8')).projects ?? {}
const projekt = projekte[alias]
if (!projekt) {
  console.error(`Kein Projekt „${alias}“ in .firebaserc.`)
  process.exit(1)
}

const werte = {}
for (const name of [`.env.${projekt}`, `.env.${alias}`]) {
  const datei = join(wurzel, 'functions', name)
  if (!existsSync(datei)) continue
  for (const zeile of readFileSync(datei, 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(zeile)
    if (m) werte[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}

const fehler = []
if (!werte.BREVO_SMTP_LOGIN) fehler.push('BREVO_SMTP_LOGIN fehlt (README, „E-Mails“) – ohne ihn verschicken die Functions nichts.')
if (werte.APP_CHECK_PFLICHT === 'false') fehler.push('APP_CHECK_PFLICHT=false – im echten Projekt muss App Check eingeschaltet sein (README, „Sicherheit und Missbrauch“).')

if (fehler.length) {
  console.error(`Deploy nach „${alias}“ (${projekt}) abgebrochen – functions/.env.${projekt} oder functions/.env.${alias}:`)
  for (const f of fehler) console.error(`  - ${f}`)
  process.exit(1)
}
console.log(`Konfiguration für ${projekt} vollständig.`)
