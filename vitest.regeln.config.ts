import { defineConfig } from 'vitest/config'

// Nur die Regeltests, gegen den Emulator (npm run test:regeln).
export default defineConfig({
  test: { environment: 'node', include: ['tests/regeln/**/*.test.ts'], testTimeout: 15_000, fileParallelism: false },
})
