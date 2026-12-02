// Used by check.ps1 (`vitest run --root fork-plugins/agent-profile-editor`). Resolves `orca`,
// `orca/jsx-runtime` and `orca/testing` to the runtime and test kit Orca ships, as the config that
// `orca plugin test` writes does, so a test can mount a panel. Not `orca plugin test` itself: its Node
// runner refuses the panel's imports from src/shared (outside the plugin folder).
import path from 'node:path'
import { defineConfig } from 'vitest/config'

const declarative = path.resolve(import.meta.dirname, '../../resources/plugins/declarative')
const runtime = path.join(declarative, 'orca-runtime.mjs')

export default defineConfig({
  oxc: { jsx: { runtime: 'automatic', importSource: 'orca' } },
  resolve: {
    alias: [
      { find: /^orca$/, replacement: runtime },
      { find: /^orca\/jsx-(?:dev-)?runtime$/, replacement: runtime },
      {
        find: /^orca\/testing$/,
        replacement: path.join(declarative, 'orca-testing.mjs')
      }
    ]
  },
  test: {
    include: ['test/**/*.test.{ts,tsx}'],
    // One runtime instance for the panel and the kit: never let vite-node externalize them.
    server: { deps: { inline: [/resources[\\/]plugins[\\/]declarative/] } }
  }
})
