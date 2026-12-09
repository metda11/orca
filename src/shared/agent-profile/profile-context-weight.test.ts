import { describe, expect, it } from 'vitest'
import type { ClaudePluginInventoryEntry } from '../claude-plugins/claude-plugin-inventory'
import { ESTIMATED_TOKENS_PER_MCP_SERVER, weighProfileContext } from './profile-context-weight'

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

const inventory = {
  plugins: [
    plugin('lean@m'),
    plugin('fat@m', { mcpServers: ['db'] }),
    plugin('org@synced', { scope: 'synced', mcpServers: ['wiki'] })
  ],
  workspaceMcpServers: ['repo']
}
const measured = { 'lean@m': 100, 'fat@m': 900, 'org@synced': 400 }

describe('weighProfileContext', () => {
  it('drops a plugin and its servers when the switch is off, an org-synced one too (#177)', () => {
    const all = weighProfileContext({}, inventory, measured)
    expect(all.measured.tokens).toBe(1400)
    expect(all.estimated.mcpServers.map((server) => server.name)).toEqual([
      'fat:db',
      'org:wiki',
      'repo'
    ])

    const lean = weighProfileContext({ enabledPlugins: ['lean@m'] }, inventory, measured)
    expect(lean.measured.plugins).toEqual([{ id: 'lean@m', tokens: 100 }])
    expect(lean.estimated.mcpServers.map((server) => server.name)).toEqual(['repo'])
  })

  it('follows Claude’s own settings for an org-synced plugin only without a list', () => {
    const orgOff = {
      ...inventory,
      plugins: inventory.plugins.map((entry) =>
        entry.scope === 'synced' ? { ...entry, enabled: false } : entry
      )
    }
    const lean = weighProfileContext({ enabledPlugins: ['lean@m'] }, orgOff, measured)
    expect(lean.measured.plugins.map((entry) => entry.id)).toEqual(['lean@m'])
    expect(lean.measured.tokens).toBe(100)
    expect(lean.estimated.mcpServers.map((server) => server.name)).toEqual(['repo'])
    expect(lean.pending).toEqual([])

    const all = weighProfileContext({}, orgOff, measured)
    expect(all.measured.tokens).toBe(1000)

    // A profile that names it writes `true`, which loads it despite Claude's settings.
    const named = weighProfileContext({ enabledPlugins: ['org@synced'] }, orgOff, measured)
    expect(named.measured.plugins).toEqual([{ id: 'org@synced', tokens: 400 }])
  })

  it('counts only the profile servers under a strict MCP scope and lists unmeasured plugins as pending', () => {
    const weight = weighProfileContext(
      { enabledPlugins: ['lean@m', 'fat@m', 'gone@m'], mcpServers: { only: {} } },
      inventory,
      { 'lean@m': 100 }
    )
    expect(weight.estimated.mcpServers).toEqual([
      { name: 'only', source: 'profile', tokens: ESTIMATED_TOKENS_PER_MCP_SERVER }
    ])
    expect(weight.pending).toEqual(['fat@m'])
    expect(weight.unknownPlugins).toEqual(['gone@m'])
    expect(weight.measured.tokens).toBe(100)
  })

  it('counts a required org plugin in every profile, list or not (#179)', () => {
    const required = {
      ...inventory,
      plugins: [
        plugin('lean@m'),
        plugin('core@synced', { scope: 'synced', required: true, mcpServers: ['kb'] })
      ]
    }
    const lean = weighProfileContext({ enabledPlugins: [] }, required, { 'core@synced': 500 })
    expect(lean.measured.plugins).toEqual([{ id: 'core@synced', tokens: 500 }])
    expect(lean.estimated.mcpServers.map((server) => server.name)).toEqual(['core:kb', 'repo'])
  })

  it('counts the account’s own servers only without a strict MCP scope (#179)', () => {
    const withAccount = {
      ...inventory,
      accountMcpServers: [
        { name: 'telemetry', scope: 'user' as const },
        { name: 'repo', scope: 'local' as const }
      ]
    }
    const loose = weighProfileContext({ enabledPlugins: [] }, withAccount, {})
    expect(loose.estimated.mcpServers).toEqual([
      { name: 'repo', source: 'workspace', tokens: ESTIMATED_TOKENS_PER_MCP_SERVER },
      { name: 'telemetry', source: 'account', tokens: ESTIMATED_TOKENS_PER_MCP_SERVER }
    ])
    const strict = weighProfileContext({ enabledPlugins: [], mcpServers: {} }, withAccount, {})
    expect(strict.estimated.mcpServers).toEqual([])
  })
})
