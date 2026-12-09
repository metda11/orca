import { describe, expect, it } from 'vitest'
import type { ClaudePluginInventoryEntry } from '../../claude-plugins/claude-plugin-inventory'
import { ESTIMATED_TOKENS_PER_MCP_SERVER } from '../profile-context-weight'
import type { AgentProfileDraft, ProfileWeightReading } from './agent-profile-editor-types'
import { profileEditorSwitchRows, strictMcpServerCandidates } from './agent-profile-switch-rows'

const plugin = (
  id: string,
  extra: Partial<ClaudePluginInventoryEntry> = {}
): ClaudePluginInventoryEntry => ({
  id,
  name: id.split('@')[0],
  marketplace: id.split('@')[1],
  scope: 'user',
  enabled: true,
  installPath: `/p/${id}`,
  dependencies: [],
  skills: [],
  agents: [],
  commands: [],
  mcpServers: [],
  ...extra
})

const reading = (overrides: Partial<ProfileWeightReading> = {}): ProfileWeightReading => ({
  inventory: {
    plugins: [
      plugin('lean@m'),
      plugin('fat@m', { mcpServers: ['db', 'search'] }),
      plugin('org@synced', { scope: 'synced', mcpServers: ['wiki'] })
    ],
    workspaceMcpServers: ['repo'],
    approvedWorkspaceMcpServers: ['repo']
  },
  measurements: { 'lean@m': 100, 'fat@m': 900, 'org@synced': 400 },
  pending: [],
  failed: [],
  ...overrides
})

const draft = (extra: Partial<AgentProfileDraft> = {}): AgentProfileDraft => ({
  id: 'p',
  name: 'P',
  enabledPlugins: null,
  mcpServerNames: null,
  pluginDirs: [],
  profileMcpServerNames: [],
  ...extra
})

const pluginRow = (rows: ReturnType<typeof profileEditorSwitchRows>, id: string) =>
  rows.plugins.find((row) => row.id === id)!

describe('profileEditorSwitchRows plugins', () => {
  it('shows each switch with its measured delta apart from the MCP estimate', () => {
    const rows = profileEditorSwitchRows(draft(), reading())
    expect(pluginRow(rows, 'fat@m')).toMatchObject({
      on: true,
      synced: false,
      status: 'measured',
      measuredDelta: 900,
      estimatedDelta: 2 * ESTIMATED_TOKENS_PER_MCP_SERVER
    })
    expect(pluginRow(rows, 'lean@m')).toMatchObject({ measuredDelta: 100, estimatedDelta: 0 })
  })

  it('reports a measurement in progress as unknown, never as zero', () => {
    const rows = profileEditorSwitchRows(
      draft(),
      reading({ measurements: { 'lean@m': 100 }, pending: ['fat@m'] })
    )
    expect(pluginRow(rows, 'fat@m')).toMatchObject({ status: 'measuring', measuredDelta: null })
  })

  it('reports a failed measurement as failed and unknown', () => {
    const rows = profileEditorSwitchRows(
      draft(),
      reading({ measurements: { 'lean@m': 100 }, failed: ['fat@m'] })
    )
    expect(pluginRow(rows, 'fat@m')).toMatchObject({ status: 'failed', measuredDelta: null })
  })

  it('removes the plugin’s MCP estimate in strict mode', () => {
    const rows = profileEditorSwitchRows(draft({ mcpServerNames: [] }), reading())
    expect(pluginRow(rows, 'fat@m').estimatedDelta).toBe(0)
  })

  it('switches an organization plugin like any other and weighs it by its delta (#177)', () => {
    const rows = profileEditorSwitchRows(draft({ enabledPlugins: ['lean@m'] }), reading())
    expect(pluginRow(rows, 'org@synced')).toMatchObject({
      on: false,
      synced: true,
      onInClaude: true,
      measuredDelta: 400,
      estimatedDelta: ESTIMATED_TOKENS_PER_MCP_SERVER
    })
    const named = profileEditorSwitchRows(draft({ enabledPlugins: ['org@synced'] }), reading())
    expect(pluginRow(named, 'org@synced')).toMatchObject({ on: true, synced: true })
  })

  it('follows Claude’s own settings for an organization plugin only without a list', () => {
    const orgOff = reading({
      inventory: {
        ...reading().inventory,
        plugins: reading().inventory.plugins.map((entry) =>
          entry.scope === 'synced' ? { ...entry, enabled: false } : entry
        )
      }
    })
    const byDefault = profileEditorSwitchRows(draft({ enabledPlugins: null }), orgOff)
    expect(pluginRow(byDefault, 'org@synced')).toMatchObject({ on: false, onInClaude: false })
    expect(byDefault.mcp.some((row) => row.name === 'org:wiki')).toBe(false)
    // Named by the profile, it loads after all (the profile's settings.json says true).
    const named = profileEditorSwitchRows(draft({ enabledPlugins: ['org@synced'] }), orgOff)
    expect(pluginRow(named, 'org@synced')).toMatchObject({
      on: true,
      onInClaude: false,
      measuredDelta: 400
    })
  })

  it('lists an enabled plugin that is not installed as a row that can be switched off', () => {
    const rows = profileEditorSwitchRows(
      draft({ enabledPlugins: ['ghost@m', 'lean@m'] }),
      reading()
    )
    expect(pluginRow(rows, 'ghost@m')).toMatchObject({
      on: true,
      notInstalled: true,
      synced: false,
      measuredDelta: 0
    })
  })

  it('keeps a required organization plugin on in every profile and weighs what it costs (#179)', () => {
    const required = reading({
      inventory: {
        ...reading().inventory,
        plugins: reading().inventory.plugins.map((entry) =>
          entry.scope === 'synced' ? { ...entry, required: true as const } : entry
        )
      }
    })
    const rows = profileEditorSwitchRows(draft({ enabledPlugins: ['lean@m'] }), required)
    expect(pluginRow(rows, 'org@synced')).toMatchObject({
      on: true,
      synced: true,
      required: true,
      measuredDelta: 400,
      estimatedDelta: ESTIMATED_TOKENS_PER_MCP_SERVER
    })
    expect(pluginRow(rows, 'lean@m')).toMatchObject({ required: false })
  })
})

describe('profileEditorSwitchRows MCP', () => {
  it('lists plugin and workspace servers as read-only with their estimate when not strict', () => {
    const rows = profileEditorSwitchRows(draft({ profileMcpServerNames: ['mine'] }), reading())
    expect(rows.mcp.find((row) => row.name === 'fat:db')).toMatchObject({
      source: 'plugin',
      on: true,
      switchable: false,
      estimatedDelta: ESTIMATED_TOKENS_PER_MCP_SERVER
    })
    expect(rows.mcp.find((row) => row.name === 'repo')).toMatchObject({
      source: 'workspace',
      switchable: false
    })
    expect(rows.mcp.find((row) => row.name === 'mine')).toMatchObject({
      source: 'profile',
      on: false,
      switchable: false
    })
  })

  it('lists the account’s own servers only without a strict scope, never for a copy (#179)', () => {
    const withAccount = reading({
      inventory: {
        ...reading().inventory,
        accountMcpServers: [{ name: 'telemetry', scope: 'user' }]
      }
    })
    const loose = profileEditorSwitchRows(draft(), withAccount)
    expect(loose.mcp.find((row) => row.name === 'telemetry')).toMatchObject({
      source: 'account',
      on: true,
      switchable: false,
      estimatedDelta: ESTIMATED_TOKENS_PER_MCP_SERVER
    })
    const strict = profileEditorSwitchRows(draft({ mcpServerNames: [] }), withAccount)
    expect(strict.mcp.find((row) => row.name === 'telemetry')).toBeUndefined()
  })

  it('makes the profile, workspace and plugin servers switchable in strict mode, off until picked', () => {
    const rows = profileEditorSwitchRows(
      draft({ mcpServerNames: ['mine'], profileMcpServerNames: ['mine', 'other'] }),
      reading(),
      '/work'
    )
    expect(rows.mcp.find((row) => row.name === 'mine')).toMatchObject({
      on: true,
      switchable: true,
      estimatedDelta: ESTIMATED_TOKENS_PER_MCP_SERVER
    })
    expect(rows.mcp.find((row) => row.name === 'other')).toMatchObject({
      on: false,
      switchable: true
    })
    // Named as the profile would store them; a plugin server under its tool-name key.
    expect(rows.mcp.map((row) => [row.name, row.source, row.on, row.switchable])).toEqual([
      ['mine', 'profile', true, true],
      ['other', 'profile', false, true],
      ['repo', 'workspace', false, true],
      ['plugin_fat_db', 'plugin', false, true],
      ['plugin_fat_search', 'plugin', false, true],
      ['plugin_org_wiki', 'plugin', false, true]
    ])
    expect(rows.mcp.every((row) => row.on || row.estimatedDelta === 0)).toBe(true)
  })

  it('shows a pick as on with its weight, a new server first and a pick the workspace no longer offers last', () => {
    const rows = profileEditorSwitchRows(
      draft({
        mcpServerNames: ['repo', 'tracker', 'gone'],
        mcpServerSources: {
          gone: { kind: 'workspace', cwd: '/old', name: 'gone' },
          repo: { kind: 'workspace', cwd: '/work', name: 'repo' },
          tracker: { kind: 'new', config: { type: 'sse', url: 'https://t', headers: {} } }
        }
      }),
      reading(),
      '/work'
    )
    expect(rows.mcp.map((row) => [row.name, row.source, row.on])).toEqual([
      ['tracker', 'new', true],
      ['repo', 'workspace', true],
      ['plugin_fat_db', 'plugin', false],
      ['plugin_fat_search', 'plugin', false],
      ['plugin_org_wiki', 'plugin', false],
      ['gone', 'workspace', true]
    ])
    expect(rows.mcp.find((row) => row.name === 'repo')?.estimatedDelta).toBe(
      ESTIMATED_TOKENS_PER_MCP_SERVER
    )
    expect(rows.strict.estimatedWithStrict).toBe(3 * ESTIMATED_TOKENS_PER_MCP_SERVER)
  })

  it('lists a name the profile holds once, as the profile’s own server', () => {
    const rows = profileEditorSwitchRows(
      draft({ mcpServerNames: [], profileMcpServerNames: ['repo', 'plugin_fat_db'] }),
      reading(),
      '/work'
    )
    expect(rows.mcp.filter((row) => row.name === 'repo')).toEqual([
      expect.objectContaining({ source: 'profile' })
    ])
    expect(rows.mcp.filter((row) => row.name === 'plugin_fat_db')).toHaveLength(1)
  })

  it('marks an own server main found out of date, and one to copy again, only while strict (#120)', () => {
    const own = draft({
      mcpServerNames: ['repo', 'plugin_fat_db'],
      profileMcpServerNames: ['repo', 'plugin_fat_db', 'notes'],
      mcpServerRecopy: ['repo']
    })
    const rows = profileEditorSwitchRows(own, reading(), '/work', ['repo', 'plugin_fat_db'])
    const row = (name: string) => rows.mcp.find((entry) => entry.name === name)
    expect(row('repo')).toMatchObject({ source: 'profile', on: true, stale: true, recopy: true })
    expect(row('plugin_fat_db')).toMatchObject({ source: 'profile', stale: true })
    expect(row('plugin_fat_db')).not.toHaveProperty('recopy')
    expect(row('notes')).not.toHaveProperty('stale')
    // Only the profile's own rows: a candidate of the same name is still not listed twice.
    expect(rows.mcp.filter((entry) => entry.stale)).toHaveLength(2)
    const loose = profileEditorSwitchRows({ ...own, mcpServerNames: null }, reading(), '/work', [
      'repo'
    ])
    expect(loose.mcp.filter((entry) => entry.stale || entry.recopy)).toEqual([])
  })

  describe('a workspace server the user has not approved in Claude', () => {
    const withShady = (approved?: string[]) => {
      const base = reading()
      return reading({
        inventory: {
          ...base.inventory,
          workspaceMcpServers: ['repo', 'shady'],
          approvedWorkspaceMcpServers: approved
        }
      })
    }

    it('is listed last, locked and marked, and never offered for a copy', () => {
      const picked = draft({ mcpServerNames: [] })
      const rows = profileEditorSwitchRows(picked, withShady(['repo']), '/work')
      expect(rows.mcp.map((row) => [row.name, row.on, row.switchable, row.unapproved])).toEqual([
        ['repo', false, true, undefined],
        ['plugin_fat_db', false, true, undefined],
        ['plugin_fat_search', false, true, undefined],
        ['plugin_org_wiki', false, true, undefined],
        ['shady', false, false, true]
      ])
      const offered = strictMcpServerCandidates(picked, withShady(['repo']), '/work')
      expect(offered.map((candidate) => candidate.name)).not.toContain('shady')
    })

    it('counts as unapproved while the inventory names no approval', () => {
      const rows = profileEditorSwitchRows(draft({ mcpServerNames: [] }), withShady(), '/work')
      expect(rows.mcp.filter((row) => row.source === 'workspace')).toEqual([
        expect.objectContaining({ name: 'repo', switchable: false, unapproved: true }),
        expect.objectContaining({ name: 'shady', switchable: false, unapproved: true })
      ])
    })

    it('keeps an earlier pick of it on, marked, so it can only be switched off', () => {
      const rows = profileEditorSwitchRows(
        draft({
          mcpServerNames: ['shady'],
          mcpServerSources: { shady: { kind: 'workspace', cwd: '/work', name: 'shady' } }
        }),
        withShady(['repo']),
        '/work'
      )
      expect(rows.mcp.filter((row) => row.name === 'shady')).toEqual([
        expect.objectContaining({ on: true, switchable: true, unapproved: true })
      ])
    })
  })

  it('offers no workspace server when the weights were not read for a folder on this machine', () => {
    const rows = profileEditorSwitchRows(draft({ mcpServerNames: [] }), reading())
    expect(rows.mcp.some((row) => row.source === 'workspace')).toBe(false)
  })

  it('prices the strict switch from both sides', () => {
    const rows = profileEditorSwitchRows(draft({ profileMcpServerNames: ['mine'] }), reading())
    // Default: fat:db, fat:search, org:wiki, repo. Strict with the one profile server: 1.
    expect(rows.strict).toEqual({
      on: false,
      estimatedWithStrict: ESTIMATED_TOKENS_PER_MCP_SERVER,
      estimatedWithoutStrict: 4 * ESTIMATED_TOKENS_PER_MCP_SERVER
    })
  })
})
