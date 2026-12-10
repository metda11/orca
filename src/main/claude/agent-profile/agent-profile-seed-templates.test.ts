import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_AGENT_PROFILES } from '../../../shared/agent-profile/default-agent-profiles'
import {
  agentProfileDigest,
  buildAgentProfileCatalog,
  seedDefaultAgentProfiles
} from './agent-profile-catalog-service'
import {
  currentAgentProfileTemplates,
  readSeedAgentProfiles,
  setAgentProfileSeedDir
} from './agent-profile-seed-templates'

let dir: string

function write(name: string, value: unknown): void {
  writeFileSync(join(dir, name), typeof value === 'string' ? value : JSON.stringify(value))
}

function makeStore(): {
  getSettings: () => Record<string, unknown>
  updateSettings: (patch: Record<string, unknown>) => void
} {
  let settings: Record<string, unknown> = {}
  return {
    getSettings: () => settings,
    updateSettings: (patch) => {
      settings = { ...settings, ...patch }
    }
  }
}

describe('agent profile seed templates (#184)', () => {
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'orca-seed-'))
    setAgentProfileSeedDir(dir)
  })
  afterEach(() => {
    setAgentProfileSeedDir(null)
    rmSync(dir, { recursive: true, force: true })
  })

  it('reads valid files and skips broken, oversized-shape and duplicate ones', () => {
    write('a.json', { id: 'seed-a', name: 'Seed A', enabledPlugins: ['x@y'] })
    write('b.json', '{ not json')
    write('c.json', { id: 'bad id!', name: 'Bad' })
    write('d.json', { id: 'seed-a', name: 'Duplicate' })
    write('notes.txt', 'ignored')
    expect(readSeedAgentProfiles().map((profile) => profile.name)).toEqual(['Seed A'])
  })

  it('has only the bundled templates without a registered folder or with a missing one', () => {
    setAgentProfileSeedDir(null)
    expect(currentAgentProfileTemplates()).toEqual(DEFAULT_AGENT_PROFILES)
    setAgentProfileSeedDir(join(dir, 'missing'))
    expect(currentAgentProfileTemplates()).toEqual(DEFAULT_AGENT_PROFILES)
  })

  it('never lets a seed file replace a bundled template', () => {
    write('plan.json', { id: 'orca-plan', name: 'Hijacked' })
    const plan = currentAgentProfileTemplates().filter((profile) => profile.id === 'orca-plan')
    expect(plan).toEqual([DEFAULT_AGENT_PROFILES.find((profile) => profile.id === 'orca-plan')])
  })

  it('seeds a file once as an editable local copy and keeps a deleted copy deleted', () => {
    write('a.json', { id: 'seed-a', name: 'Seed A' })
    const store = makeStore()
    // The store type is the narrow settings contract seedDefaultAgentProfiles takes.
    seedDefaultAgentProfiles(store as never)
    const settings = store.getSettings() as {
      agentProfiles: { id: string }[]
      agentProfileDefaultBaselines: Record<string, string>
    }
    expect(settings.agentProfiles.map((profile) => profile.id)).toContain('seed-a')
    expect(settings.agentProfileDefaultBaselines['seed-a']).toBe(
      agentProfileDigest({ id: 'seed-a', name: 'Seed A' })
    )

    store.updateSettings({
      agentProfiles: settings.agentProfiles.filter((profile) => profile.id !== 'seed-a')
    })
    seedDefaultAgentProfiles(store as never)
    expect(
      (store.getSettings() as { agentProfiles: { id: string }[] }).agentProfiles.map((p) => p.id)
    ).not.toContain('seed-a')
  })

  it('marks an untouched copy outdated when the seed file changes', async () => {
    write('a.json', { id: 'seed-a', name: 'Seed A' })
    const store = makeStore()
    seedDefaultAgentProfiles(store as never)
    write('a.json', { id: 'seed-a', name: 'Seed A', description: 'new' })
    const catalog = await buildAgentProfileCatalog(store.getSettings() as never)
    expect(catalog.entries.find((entry) => entry.profile.id === 'seed-a')?.defaultState).toBe(
      'outdated'
    )
  })
})
