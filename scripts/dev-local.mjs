// npm run dev:local – Emulatoren (Auth, Firestore, Functions) mit Demo-Daten und Dev-Server.
// Die Functions laufen im Emulator aus functions/lib, also werden sie vorher gebaut.
import { execSync, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'

if (!existsSync('functions/node_modules')) execSync('npm --prefix functions install', { stdio: 'inherit' })
execSync('npm --prefix functions run build', { stdio: 'inherit' })

const kind = spawn(
  'npx',
  ['firebase', 'emulators:exec', '--only', 'auth,firestore,functions,storage', '--project', 'demo-semmelpost', '--ui',
    'node scripts/seed-emulator.ts && vite --mode emulator'],
  { stdio: 'inherit' },
)
kind.on('exit', (code) => process.exit(code ?? 0))
