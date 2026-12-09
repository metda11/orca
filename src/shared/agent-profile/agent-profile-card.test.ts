import { describe, expect, it } from 'vitest'
import type { AgentProfileCatalogEntry } from './agent-profile-catalog'
import { describeAgentProfile, type AgentProfileCardReading } from './agent-profile-card'
import { ESTIMATED_TOKENS_PER_MCP_SERVER } from './profile-context-weight'

function plugin(
  id: string,
  over: Partial<AgentProfileCardReading['inventory']['plugins'][number]> = {}
): AgentProfileCardReading['inventory']['plugins'][number] {
  return {
    id,
    name: id.split('@')[0] ?? id,
    marketplace: 'm',
    scope: 'user',
    enabled: true,
    installPath: `/p/${id}`,
    dependencies: [],
    skills: [],
    agents: [],
    commands: [],
    mcpServers: [],
    ...over
  }
}

const reading: AgentProfileCardReading = {
  inventory: {
    plugins: [
      plugin('a@m', { skills: ['s1', 's2'], mcpServers: ['files'] }),
      plugin('b@m', { scope: 'synced' }),
      plugin('c@m', { enabled: false })
    ],
    workspaceMcpServers: ['wsrv']
  },
  measurements: { 'a@m': 100, 'b@m': 50 }
}

const local = (profile: AgentProfileCatalogEntry['profile']): AgentProfileCatalogEntry => ({
  profile,
  origin: 'local',
  readOnly: false
})

describe('describeAgentProfile', () => {
  it('lists what an enabledPlugins profile switches off, synced ones included, never disabled plugins', () => {
    const card = describeAgentProfile(
      local({ id: 'p', name: 'P', enabledPlugins: ['x@m'] }),
      reading
    )
    expect(card.switchesOff.plugins).toEqual(['a@m', 'b@m'])
    expect(card.unknownPlugins).toEqual(['x@m'])
    expect(card.brings.plugins).toEqual([])
  })

  it('neither lists nor weighs a synced plugin Claude’s own settings switch off', () => {
    const orgOff: AgentProfileCardReading = {
      ...reading,
      inventory: {
        ...reading.inventory,
        plugins: reading.inventory.plugins.map((p) =>
          p.scope === 'synced' ? { ...p, enabled: false } : p
        )
      }
    }
    const card = describeAgentProfile(
      local({ id: 'p', name: 'P', enabledPlugins: ['a@m'] }),
      orgOff
    )
    expect(card.brings.plugins?.map((p) => p.id)).toEqual(['a@m'])
    expect(card.weight?.measured.tokens).toBe(100)
    // Claude's settings switched it off, not the profile.
    expect(card.switchesOff.plugins).toEqual([])
  })

  it('counts plugin and workspace servers as off under a strict MCP scope', () => {
    const card = describeAgentProfile(
      local({ id: 'p', name: 'P', mcpServers: { own: { command: 'x' } } }),
      reading
    )
    expect(card.switchesOff.mcp).toEqual(['wsrv', 'a:files'])
    expect(card.brings.mcpServers).toEqual(['own'])
    expect(card.weight?.estimated.tokens).toBe(ESTIMATED_TOKENS_PER_MCP_SERVER)
  })

  it('never lists a required org plugin as switched off and counts it as brought (#179)', () => {
    const required: AgentProfileCardReading = {
      ...reading,
      inventory: {
        ...reading.inventory,
        plugins: reading.inventory.plugins.map((p) =>
          p.scope === 'synced' ? { ...p, required: true as const } : p
        )
      }
    }
    const card = describeAgentProfile(local({ id: 'p', name: 'P', enabledPlugins: [] }), required)
    expect(card.switchesOff.plugins).toEqual(['a@m'])
    expect(card.brings.plugins?.map((p) => p.id)).toEqual(['b@m'])
  })

  it('counts the account’s own servers as off under a strict MCP scope (#179)', () => {
    const card = describeAgentProfile(local({ id: 'p', name: 'P', mcpServers: {} }), {
      ...reading,
      inventory: { ...reading.inventory, accountMcpServers: [{ name: 'tele', scope: 'user' }] }
    })
    expect(card.switchesOff.mcp).toEqual(['wsrv', 'tele', 'a:files'])
  })

  it('does not claim "nothing off" before the plugin list is known', () => {
    const card = describeAgentProfile(
      local({ id: 'p', name: 'P', enabledPlugins: ['a@m'], mcpServers: {} }),
      null
    )
    expect(card.switchesOff.plugins).toBeNull()
    expect(card.switchesOff.mcp).toBeNull()
    expect(card.brings.plugins).toBeNull()
  })

  it('reports plugin contents and a pending measurement', () => {
    const card = describeAgentProfile(null, {
      ...reading,
      measurements: { 'b@m': 50 }
    })
    expect(card.name).toBeNull()
    expect(card.brings.plugins?.find((p) => p.id === 'a@m')).toMatchObject({
      skills: 2,
      tokens: null
    })
    expect(card.weight?.pending).toEqual(['a@m'])
  })

  it('shows permission facts apart from the free note', () => {
    const card = describeAgentProfile(
      {
        profile: {
          id: 'p',
          name: 'P',
          permissionMode: 'plan',
          disallowedTools: ['Edit'],
          permissionsNote: ' Asks first. '
        },
        origin: 'central',
        readOnly: true
      },
      null
    )
    expect(card.permissions).toEqual({
      mode: 'plan',
      allowedTools: [],
      disallowedTools: ['Edit'],
      note: 'Asks first.'
    })
  })

  // The outdated/edited/local rule itself is tested with agentProfileDisplayFields; this only pins the wiring.
  it('takes the display fields of the catalog entry', () => {
    const entry: AgentProfileCatalogEntry = {
      profile: { id: 'orca-plan', name: 'Plan only', permissionMode: 'plan' },
      origin: 'default',
      defaultState: 'outdated',
      readOnly: false
    }
    expect(describeAgentProfile(entry, null)).toMatchObject({
      group: 'Orca',
      description: expect.stringContaining('Plans a change')
    })
  })
})
