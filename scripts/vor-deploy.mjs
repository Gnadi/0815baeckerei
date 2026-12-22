// Prüft vor `npm run deploy:backend`, ob die Konfiguration des echten Projekts vollständig ist.
// Die Werte stehen in functions/.env.<projekt-id> oder functions/.env.<alias> (nicht im Repository,
// siehe .gitignore). Fehlt die Datei – etwa auf einem frischen Checkout oder einem anderen Rechner –,
// würden die Functions mit Standardwerten deployt: ohne SMTP-Login, also ohne E-Mails. Lieber hier abbrechen.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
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

// Nur einen Stand deployen, der auch im Repository steht: Sonst lässt sich nicht nachvollziehen (und nicht
// zurückrollen), was im echten Projekt läuft.
const offen = execFileSync('git', ['status', '--porcelain'], { cwd: wurzel, encoding: 'utf8' }).trim()
if (offen) {
  console.error('Deploy abgebrochen: Es gibt nicht committete Änderungen (git status). Erst committen.')
  process.exit(1)
}

// Ins echte Projekt nur mit ausdrücklicher Bestätigung – ein versehentliches `npm run deploy:backend` (auch
// durch einen Agenten ohne Terminal) bricht hier ab. Ohne Terminal: DEPLOY_BESTAETIGT=<projekt-id> setzen.
if (process.env.DEPLOY_BESTAETIGT !== projekt) {
  if (!process.stdin.isTTY) {
    console.error(`Deploy abgebrochen: zur Bestätigung DEPLOY_BESTAETIGT=${projekt} setzen.`)
    process.exit(1)
  }
  const frage = createInterface({ input: process.stdin, output: process.stdout })
  const antwort = await frage.question(`Ins echte Projekt ${projekt} deployen? Zum Bestätigen die Projekt-ID eintippen: `)
  frage.close()
  if (antwort.trim() !== projekt) {
    console.error('Abgebrochen.')
    process.exit(1)
  }
}
