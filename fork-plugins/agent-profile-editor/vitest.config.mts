import { defineConfig } from 'vitest/config'

// Run from the repo root: `npx vitest run --config fork-plugins/agent-profile-editor/vitest.config.mts`.
export default defineConfig({
  root: import.meta.dirname,
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts']
  }
})
