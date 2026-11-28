import { defineConfig } from 'vitest/config'

// Tests gegen die Emulatoren: Regeln und die Logik der Cloud Functions (npm run test:emulator).
export default defineConfig({
  test: { environment: 'node', include: ['tests/emulator/**/*.test.ts'], testTimeout: 15_000, fileParallelism: false },
})
