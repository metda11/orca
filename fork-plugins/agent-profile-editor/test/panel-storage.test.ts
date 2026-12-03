// The worker keeps the key behind the map's workspace fingerprint in the plugin storage (#156). The
// host gives `storage:own` to every surface of the plugin, panels included, so the rule that a panel
// never sees the key holds only as long as no panel source touches the plugin storage.
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const SRC = new URL('../src/', import.meta.url)
// The worker is the one surface that reads and writes the storage.
const WORKER = 'worker.ts'
const STORAGE_USE = [
  // storage.get(...), orca.storage.set(...), window.orca.storage?.keys(...)
  /\bstorage\s*\??\.\s*[A-Za-z]/,
  // An atom kept in the plugin storage reads and writes it too.
  /\bpersist\s*:\s*['"]storage['"]/,
  // import { storage } from 'orca'
  /import\s*\{[^}]*\bstorage\b[^}]*\}\s*from\s*['"]orca['"]/
]

const panelSources = readdirSync(SRC).filter(
  (name) => /\.(?:tsx?|html)$/.test(name) && name !== WORKER
)

describe('panel sources', () => {
  it('finds the panel sources', () => {
    expect(panelSources).toEqual(
      expect.arrayContaining(['panel.tsx', 'universe-panel.tsx', 'solar-panel.ts'])
    )
  })

  it.each(panelSources)('%s does not use the plugin storage', (name) => {
    const text = readFileSync(new URL(name, SRC), 'utf8')
    for (const pattern of STORAGE_USE) {
      expect(text).not.toMatch(pattern)
    }
  })

  it('catches what it is meant to catch', () => {
    const samples = [
      "await storage.get('workspaceFingerprintKey')",
      'window.orca.storage?.keys()',
      "atom('k', null, { persist: 'storage' })",
      "import { atom, storage } from 'orca'"
    ]
    for (const sample of samples) {
      expect(STORAGE_USE.some((pattern) => pattern.test(sample))).toBe(true)
    }
    expect(STORAGE_USE.some((pattern) => pattern.test("persist: 'plugin'"))).toBe(false)
  })
})
