import { describe, expect, it } from 'vitest'
import type {
  AgentProfileEditorEntry,
  ProfileWeightReading
} from '../editor/agent-profile-editor-types'
import { buildProfileUniverse } from './profile-universe'

const plugin = (id: string, scope: 'user' | 'synced' = 'user', mcpServers: string[] = []) => ({
  id,
  name: id.split('@')[0],
  scope,
  enabled: true,
  mcpServers
})

function reading(overrides: Partial<ProfileWeightReading> = {}): ProfileWeightReading {
  return {
    inventory: {
      plugins: [plugin('a@m'), plugin('b@m'), plugin('c@m', 'user', ['db'])],
      workspaceMcpServers: []
    },
    measurements: { 'a@m': 100, 'b@m': 200, 'c@m': 300 },
    pending: [],
    failed: [],
    ...overrides
  }
}

/** The default reading plus an organization-synced plugin, which loads in every profile. */
function withSynced(overrides: Partial<ProfileWeightReading> = {}): ProfileWeightReading {
  const base = reading()
  return {
    ...base,
    inventory: {
      ...base.inventory,
      plugins: [...base.inventory.plugins, plugin('org@s', 'synced')]
    },
    measurements: { ...base.measurements, 'org@s': 50 },
    ...overrides
  }
}

function entry(
  id: string,
  extra: {
    plugins?: string[] | null
    group?: string
    origin?: AgentProfileEditorEntry['origin']
    shadowsLocal?: boolean
    mcp?: string[]
    accountId?: string
    pluginDirs?: string[]
  } = {}
): AgentProfileEditorEntry {
  const plugins = extra.plugins === undefined ? [] : extra.plugins
  return {
    origin: extra.origin ?? 'local',
    editability:
      extra.origin === 'central'
        ? { kind: 'copy-only', reason: 'central' }
        : extra.origin === 'default'
          ? { kind: 'copy-only', reason: 'default' }
          : { kind: 'editable' },
    digest: `d-${id}`,
    ...(extra.shadowsLocal ? { shadowsLocal: true } : {}),
    profile: {
      id,
      name: id,
      ...(plugins ? { enabledPlugins: plugins } : {}),
      ...(extra.group ? { group: extra.group } : {}),
      ...(extra.mcp ? { mcpServerNames: extra.mcp } : {}),
      ...(extra.accountId ? { accountId: extra.accountId } : {}),
      ...(extra.pluginDirs ? { pluginDirs: extra.pluginDirs } : {})
    }
  }
}

const profilesOf = (universe: ReturnType<typeof buildProfileUniverse>) =>
  universe.roles.flatMap((role) => role.profiles)

describe('buildProfileUniverse', () => {
  it('is empty for an empty catalog', () => {
    expect(buildProfileUniverse({ entries: [], reading: reading() })).toEqual({
      roles: [],
      sharedPlugins: [],
      weighed: true,
      polling: false
    })
  })

  it('groups profiles by role like the picker: normalized key, alphabetical, unnamed last', () => {
    const universe = buildProfileUniverse({
      entries: [
        entry('z', { group: 'Zeta' }),
        entry('loose'),
        entry('a1', { group: ' dev  ' }),
        entry('a2', { group: 'Dev' })
      ],
      reading: reading()
    })
    expect(universe.roles.map((role) => [role.label, role.profiles.map((p) => p.id)])).toEqual([
      ['dev', ['a1', 'a2']],
      ['Zeta', ['z']],
      [null, ['loose']]
    ])
  })

  it('weighs a profile from its plugins and its MCP servers', () => {
    const universe = buildProfileUniverse({
      entries: [entry('p', { plugins: ['a@m', 'c@m'], mcp: ['one', 'two'] })],
      reading: reading()
    })
    const [profile] = profilesOf(universe)
    expect(profile.tokens).toEqual({ measured: 400, estimated: 6000, total: 6400 })
    expect(profile.plugins.map((p) => [p.id, p.tokens, p.state])).toEqual([
      ['a@m', 100, 'measured'],
      ['c@m', 300, 'measured']
    ])
    expect(profile.mcp).toEqual({ count: 2, tokens: 6000 })
    expect(profile.switchesOff).toEqual(['b'])
    expect(universe.roles[0].tokens).toBe(6400)
  })

  it('treats a pending measurement as a lower bound and asks to poll', () => {
    const universe = buildProfileUniverse({
      entries: [entry('p', { plugins: ['a@m', 'b@m'] })],
      reading: reading({ measurements: { 'a@m': 100 }, pending: ['b@m'] })
    })
    const [profile] = profilesOf(universe)
    expect(profile.lowerBound).toBe(true)
    expect(profile.plugins.find((p) => p.id === 'b@m')).toMatchObject({
      state: 'pending',
      tokens: null
    })
    expect(universe.polling).toBe(true)
  })

  it('does not poll for a failed or never-measured plugin', () => {
    const universe = buildProfileUniverse({
      entries: [entry('p', { plugins: ['a@m', 'b@m', 'c@m'] })],
      reading: reading({ measurements: { 'a@m': 100 }, failed: ['b@m'] })
    })
    const [profile] = profilesOf(universe)
    expect(profile.plugins.map((p) => [p.id, p.state])).toEqual([
      ['a@m', 'measured'],
      ['b@m', 'failed'],
      ['c@m', 'unmeasurable']
    ])
    expect(profile.lowerBound).toBe(false)
    expect(profile.unmeasured).toBe(2)
    expect(universe.polling).toBe(false)
  })

  it('never turns missing numbers into 0 without a reading, and shares only from explicit lists', () => {
    const universe = buildProfileUniverse({
      entries: [
        entry('p', { plugins: ['a@m', 'x@m'], mcp: ['one'] }),
        entry('q', { plugins: ['a@m'] }),
        entry('implicit', { plugins: null })
      ],
      reading: null
    })
    expect(universe.weighed).toBe(false)
    for (const profile of profilesOf(universe)) {
      expect(profile.tokens).toBeNull()
      expect(profile.mcp).toBeNull()
    }
    expect(universe.roles[0].tokens).toBeNull()
    const implicit = profilesOf(universe).find((p) => p.id === 'implicit')
    expect(implicit).toMatchObject({ implicitPlugins: true, plugins: [] })
    expect(universe.sharedPlugins).toEqual([{ id: 'a@m', name: 'a', count: 2 }])
  })

  it('derives the plugins of an implicit list from the inventory when a reading exists', () => {
    const universe = buildProfileUniverse({
      entries: [entry('implicit', { plugins: null })],
      reading: reading()
    })
    const [profile] = profilesOf(universe)
    expect(profile.implicitPlugins).toBe(true)
    expect(profile.plugins.map((p) => [p.id, p.state])).toEqual([
      ['a@m', 'measured'],
      ['b@m', 'measured'],
      ['c@m', 'measured']
    ])
    expect(profile.switchesOff).toEqual([])
    expect(profile.tokens?.measured).toBe(600)
    // No explicit list, so nothing is shared by choice.
    expect(universe.sharedPlugins).toEqual([])
  })

  it('marks a plugin shared from two profiles on, never from one, and counts per role', () => {
    const universe = buildProfileUniverse({
      entries: [
        entry('p', { plugins: ['a@m', 'b@m'], group: 'One' }),
        entry('q', { plugins: ['a@m'], group: 'One' }),
        entry('r', { plugins: ['a@m'], group: 'Two' })
      ],
      reading: reading()
    })
    const [p, q, r] = profilesOf(universe)
    expect(p.plugins.map((x) => [x.id, x.shared, x.sharedCount, x.sharedInRole])).toEqual([
      ['a@m', true, 3, 2],
      ['b@m', false, 1, 1]
    ])
    expect(q.plugins[0].sharedInRole).toBe(2)
    expect(r.plugins[0]).toMatchObject({ shared: true, sharedInRole: 1 })
    expect(universe.sharedPlugins).toEqual([{ id: 'a@m', name: 'a', count: 3 }])
  })

  it('counts a pending plugin as shared, and a synced plugin only where a profile names it (#177)', () => {
    const universe = buildProfileUniverse({
      entries: [
        entry('p', { plugins: ['a@m', 'org@s'] }),
        entry('q', { plugins: ['a@m', 'org@s'] })
      ],
      reading: withSynced({ measurements: { 'org@s': 50 }, pending: ['a@m'] })
    })
    const [p] = profilesOf(universe)
    expect(p.plugins.find((x) => x.id === 'a@m')).toMatchObject({ state: 'pending', shared: true })
    const synced = p.plugins.find((x) => x.id === 'org@s')
    expect(synced).toMatchObject({ synced: true, shared: true, sharedCount: 2 })
    expect(universe.sharedPlugins.map((x) => x.id)).toEqual(['a@m', 'org@s'])

    const unnamed = buildProfileUniverse({
      entries: [entry('p', { plugins: ['a@m'] })],
      reading: withSynced()
    })
    expect(profilesOf(unnamed)[0].plugins.map((x) => x.id)).toEqual(['a@m'])
  })

  it('leaves out a synced plugin Claude’s own settings switch off, in its tiles and its weight', () => {
    const base = withSynced()
    const orgOff: ProfileWeightReading = {
      ...base,
      inventory: {
        ...base.inventory,
        plugins: base.inventory.plugins.map((p) =>
          p.scope === 'synced' ? { ...p, enabled: false } : p
        )
      }
    }
    const universe = buildProfileUniverse({
      entries: [entry('p', { plugins: ['a@m'] }), entry('implicit', { plugins: null })],
      reading: orgOff
    })
    const [p, implicit] = profilesOf(universe)
    expect(p.plugins.map((x) => x.id)).toEqual(['a@m'])
    expect(p.tokens?.measured).toBe(100)
    expect(implicit.plugins.map((x) => x.id)).toEqual(['a@m', 'b@m', 'c@m'])
    expect(implicit.tokens?.measured).toBe(600)
  })

  it('loads a required org plugin in every profile and never lists it as switched off (#179)', () => {
    const base = withSynced()
    const required: ProfileWeightReading = {
      ...base,
      inventory: {
        ...base.inventory,
        plugins: base.inventory.plugins.map((p) =>
          p.scope === 'synced' ? { ...p, required: true as const } : p
        )
      }
    }
    const universe = buildProfileUniverse({
      entries: [entry('lean', { plugins: [] })],
      reading: required
    })
    const [lean] = profilesOf(universe)
    expect(lean.plugins.map((x) => x.id)).toEqual(['org@s'])
    expect(lean.tokens?.measured).toBe(50)
    expect(lean.switchesOff).not.toContain('org')
  })

  it('marks central and default profiles read-only and passes shadowsLocal through', () => {
    const universe = buildProfileUniverse({
      entries: [
        entry('team', { origin: 'central', shadowsLocal: true, group: 'Orca' }),
        entry('tpl', { origin: 'default', group: 'Orca' })
      ],
      reading: reading()
    })
    const [team, tpl] = profilesOf(universe)
    expect(team).toMatchObject({ origin: 'central', shadowsLocal: true, editable: false })
    expect(tpl).toMatchObject({ origin: 'default', editable: false })
    expect(tpl.shadowsLocal).toBeUndefined()
    // The map lists every catalog entry it is given; hiding a local twin of a central profile is the catalog's job.
    expect(universe.roles.map((role) => role.profiles.length)).toEqual([2])
  })

  it('keeps the order whatever the weights are', () => {
    const entries = [
      entry('b', { plugins: ['a@m'] }),
      entry('a', { plugins: ['c@m'] }),
      entry('c', { plugins: [] })
    ]
    const light = buildProfileUniverse({ entries, reading: reading() })
    const heavy = buildProfileUniverse({
      entries,
      reading: reading({ measurements: { 'a@m': 99_999, 'c@m': 1 } })
    })
    expect(profilesOf(light).map((p) => p.id)).toEqual(profilesOf(heavy).map((p) => p.id))
    expect(profilesOf(light).map((p) => p.id)).toEqual(['b', 'a', 'c'])
  })

  it('counts plugin folders as unmeasured and unknown plugin ids apart', () => {
    const universe = buildProfileUniverse({
      entries: [entry('p', { plugins: ['a@m', 'gone@m'], pluginDirs: ['/x', '/y'] })],
      reading: reading()
    })
    const [profile] = profilesOf(universe)
    expect(profile.unmeasuredPluginDirs).toBe(2)
    expect(profile.unknownPlugins).toEqual(['gone@m'])
    expect(profile.plugins.map((p) => p.id)).toEqual(['a@m'])
  })

  it('flags a profile linked to a managed account', () => {
    const [profile] = profilesOf(
      buildProfileUniverse({ entries: [entry('p', { accountId: 'acc' })], reading: reading() })
    )
    expect(profile.accountLinked).toBe(true)
  })
})
