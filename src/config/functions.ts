import { connectFunctionsEmulator, getFunctions, type Functions } from 'firebase/functions'
import { EMULATOR_HOST, firebaseApp, MIT_EMULATOR } from './firebase'

// Dieselbe Region wie functions/src/index.ts.
const REGION = 'europe-west3'
let functions: Functions | null = null

export function firebaseFunctions(): Functions {
  if (!functions) {
    functions = getFunctions(firebaseApp(), REGION)
    if (MIT_EMULATOR) connectFunctionsEmulator(functions, EMULATOR_HOST, 5001)
  }
  return functions
}

export { httpsCallable } from 'firebase/functions'
