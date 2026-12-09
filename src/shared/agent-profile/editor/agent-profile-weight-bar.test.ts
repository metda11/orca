import { describe, expect, it } from 'vitest'
import type { ClaudePluginInventoryEntry } from '../../claude-plugins/claude-plugin-inventory'
import { ESTIMATED_TOKENS_PER_MCP_SERVER } from '../profile-context-weight'
import { togglePluginInDraft } from './agent-profile-draft'
import type { AgentProfileDraft, ProfileWeightReading } from './agent-profile-editor-types'
import { profileWeightBar } from './agent-profile-weight-bar'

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
      plugin('fat@m', { mcpServers: ['db'] }),
      plugin('off@m', { enabled: false })
    ],
    workspaceMcpServers: []
  },
  measurements: { 'lean@m': 100, 'fat@m': 900, 'off@m': 1000 },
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

const MCP = ESTIMATED_TOKENS_PER_MCP_SERVER

describe('profileWeightBar', () => {
  it('moves with every switch: on raises the bar, off lowers it, and the totals add up', () => {
    const r = reading()
    const before = profileWeightBar(draft(), r)
    expect(before).toMatchObject({ measured: 1000, estimated: MCP })
    expect(before.percent).toBe(Math.round(((1000 + MCP) / (2000 + MCP)) * 100))

    const on = profileWeightBar(togglePluginInDraft(draft(), r.inventory, 'off@m', true), r)
    expect(on.measured).toBe(before.measured + 1000)
    expect(on.percent).toBeGreaterThan(before.percent)
    expect(on.percent).toBe(100)

    const off = profileWeightBar(togglePluginInDraft(draft(), r.inventory, 'fat@m', false), r)
    expect(off.measured).toBe(before.measured - 900)
    expect(off.estimated).toBe(before.estimated - MCP)
    expect(off.percent).toBeLessThan(before.percent)
  })

  it('counts an org plugin in the maximum, since it has a switch like any other (#177)', () => {
    const orgOff = reading({
      inventory: {
        ...reading().inventory,
        plugins: [
          ...reading().inventory.plugins,
          plugin('org@synced', { scope: 'synced', enabled: false, mcpServers: ['wiki'] })
        ]
      },
      measurements: { ...reading().measurements, 'org@synced': 400 }
    })
    const withoutOrg = profileWeightBar(
      draft({ enabledPlugins: ['lean@m', 'fat@m', 'off@m'] }),
      orgOff
    )
    expect(withoutOrg).toMatchObject({ measured: 2000, estimated: MCP })
    expect(withoutOrg.percent).toBeLessThan(100)
    // Named by the profile it loads even though Claude's settings keep it off.
    const named = profileWeightBar(
      draft({ enabledPlugins: ['lean@m', 'fat@m', 'off@m', 'org@synced'] }),
      orgOff
    )
    expect(named).toMatchObject({ measured: 2400, estimated: 2 * MCP, percent: 100 })
  })

  it('keeps measured and estimated apart', () => {
    const bar = profileWeightBar(
      draft({ mcpServerNames: ['a', 'b'], profileMcpServerNames: ['a', 'b'] }),
      reading()
    )
    expect(bar.measured).toBe(1000)
    expect(bar.estimated).toBe(2 * MCP)
  })

  it('flags a lower bound while plugins are still being measured, and counts failures apart', () => {
    const bar = profileWeightBar(
      draft(),
      reading({ measurements: { 'lean@m': 100 }, pending: ['fat@m'], failed: ['off@m'] })
    )
    expect(bar.atLeast).toBe(true)
    expect(bar.measured).toBe(100)
    expect(profileWeightBar(draft(), reading()).atLeast).toBe(false)
    const failedOnly = profileWeightBar(
      togglePluginInDraft(draft(), reading().inventory, 'off@m', true),
      reading({ measurements: { 'lean@m': 100, 'fat@m': 900 }, failed: ['off@m'] })
    )
    expect(failedOnly).toMatchObject({ atLeast: false, failedPlugins: ['off@m'] })
  })

  it('is 0 when there is nothing to weigh and clamps to the 0 to 100 range', () => {
    const empty = reading({
      inventory: { plugins: [], workspaceMcpServers: [] },
      measurements: {}
    })
    expect(profileWeightBar(draft(), empty).percent).toBe(0)
    // Profile servers count toward the maximum too, so a strict profile tops out at 100.
    const many = profileWeightBar(
      draft({
        mcpServerNames: ['a', 'b', 'c', 'd', 'e'],
        profileMcpServerNames: ['a', 'b', 'c', 'd', 'e']
      }),
      empty
    )
    expect(many.percent).toBe(100)
  })

  it('names unknown plugins and plugin folders that carry no measurement', () => {
    const bar = profileWeightBar(
      draft({ enabledPlugins: ['ghost@m'], pluginDirs: ['/x', '/y'] }),
      reading()
    )
    expect(bar.unknownPlugins).toEqual(['ghost@m'])
    expect(bar.unmeasuredPluginDirs).toBe(2)
  })
})
