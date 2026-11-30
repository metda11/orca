import { describe, expect, it } from 'vitest'
import type { ClaudePluginInventoryEntry } from '../../claude-plugins/claude-plugin-inventory'
import { ESTIMATED_TOKENS_PER_MCP_SERVER } from '../profile-context-weight'
import type { AgentProfileDraft, ProfileWeightReading } from './agent-profile-editor-types'
import { profileEditorSwitchRows } from './agent-profile-switch-rows'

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
    workspaceMcpServers: ['repo']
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
      locked: false,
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

  it('keeps an organization plugin on and locked, and its weight still counts', () => {
    const rows = profileEditorSwitchRows(draft({ enabledPlugins: ['lean@m'] }), reading())
    expect(pluginRow(rows, 'org@synced')).toMatchObject({
      on: true,
      locked: true,
      measuredDelta: 400,
      estimatedDelta: ESTIMATED_TOKENS_PER_MCP_SERVER
    })
    expect(pluginRow(rows, 'fat@m').on).toBe(false)
  })

  it('lists an enabled plugin that is not installed as a row that can be switched off', () => {
    const rows = profileEditorSwitchRows(
      draft({ enabledPlugins: ['ghost@m', 'lean@m'] }),
      reading()
    )
    expect(pluginRow(rows, 'ghost@m')).toMatchObject({
      on: true,
      notInstalled: true,
      locked: false,
      measuredDelta: 0
    })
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

  it('makes only the profile servers switchable in strict mode and zeroes the others', () => {
    const rows = profileEditorSwitchRows(
      draft({ mcpServerNames: ['mine'], profileMcpServerNames: ['mine', 'other'] }),
      reading()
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
    expect(rows.mcp.find((row) => row.name === 'fat:db')).toMatchObject({
      on: false,
      estimatedDelta: 0
    })
    expect(rows.mcp.find((row) => row.name === 'repo')).toMatchObject({
      on: false,
      estimatedDelta: 0
    })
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
