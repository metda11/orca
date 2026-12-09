import { describe, expect, it } from 'vitest'
import type {
  ClaudeProfileLoadoutReport,
  ClaudeProfileRunReport
} from '../../agent-usage/analytics/claude-profile-usage-types'
import type { ClaudeLoadoutUsage } from '../loadout/claude-loadout-types'
import { unusedPluginTips } from './agent-profile-unused-tips'

const NO_USE: ClaudeLoadoutUsage = { tools: [], skills: [], subagents: [], mcpServers: [] }

function run(
  overrides: {
    profileId?: string
    plugins?: string[] | null
    usage?: Partial<ClaudeLoadoutUsage> | null
  } = {}
): ClaudeProfileRunReport {
  const plugins = overrides.plugins === undefined ? ['review', 'lint'] : overrides.plugins
  return {
    runId: Math.random().toString(36),
    profileId: overrides.profileId ?? 'mine',
    profileName: 'Mine',
    startedAt: 1,
    sessionId: 's',
    cwd: null,
    model: null,
    tokens: {
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      totalTokens: 0
    },
    estimatedCostUsd: null,
    soll: { enabledPlugins: null, mcpServers: null, model: null, orgPlugins: [] },
    ist: plugins
      ? { source: 'transcript-listing', plugins, skills: [], agents: [], mcpServers: [] }
      : null,
    deviation: { status: 'not_determinable' },
    usage: overrides.usage === null ? null : { ...NO_USE, ...overrides.usage },
    offeredUnused: null
  }
}

const report = (runs: ClaudeProfileRunReport[]): ClaudeProfileLoadoutReport => ({
  runs,
  profiles: [],
  unmatchedRuns: 0
})

const scope = {
  profileIds: ['mine'],
  pluginIds: ['review@m', 'lint@m', 'org@synced']
}

describe('unusedPluginTips', () => {
  it('tips a plugin that was offered in enough runs and never called, with the run count', () => {
    const tips = unusedPluginTips(report([run(), run(), run(), run()]), scope)
    expect(tips['review@m']).toEqual({ runs: 4 })
    expect(tips['lint@m']).toEqual({ runs: 4 })
  })

  it('tips at exactly three runs and not at two', () => {
    expect(unusedPluginTips(report([run(), run(), run()]), scope)['review@m']).toEqual({ runs: 3 })
    expect(unusedPluginTips(report([run(), run()]), scope)).toEqual({})
  })

  it('does not count runs without a listing or without a usage reading', () => {
    expect(
      unusedPluginTips(report([run(), run(), run({ plugins: null }), run({ usage: null })]), scope)
    ).toEqual({})
  })

  it('ignores runs of other profiles but counts the source profile of a copy', () => {
    const runs = [run(), run(), run({ profileId: 'other' }), run({ profileId: 'other' })]
    expect(unusedPluginTips(report(runs), scope)).toEqual({})
    expect(
      unusedPluginTips(
        report([run({ profileId: 'source' }), run(), run({ profileId: 'source' })]),
        {
          ...scope,
          profileIds: ['mine', 'source']
        }
      )['review@m']
    ).toEqual({ runs: 3 })
  })

  it('does not count a run where the plugin was not offered', () => {
    const runs = [run(), run(), run({ plugins: ['lint'] })]
    expect(unusedPluginTips(report(runs), scope)['review@m']).toBeUndefined()
    expect(unusedPluginTips(report(runs), scope)['lint@m']).toEqual({ runs: 3 })
  })

  it('treats a skill, a subagent or an MCP call of the plugin as use', () => {
    const base = [run(), run(), run()]
    const withSkill = [...base, run({ usage: { skills: [{ name: 'review:go', count: 1 }] } })]
    expect(unusedPluginTips(report(withSkill), scope)['review@m']).toBeUndefined()
    const withAgent = [...base, run({ usage: { subagents: [{ name: 'review:agent', count: 1 }] } })]
    expect(unusedPluginTips(report(withAgent), scope)['review@m']).toBeUndefined()
    const withMcp = [...base, run({ usage: { mcpServers: ['plugin_review_x'] } })]
    expect(unusedPluginTips(report(withMcp), scope)['review@m']).toBeUndefined()
    expect(unusedPluginTips(report(withMcp), scope)['lint@m']).toEqual({ runs: 4 })
  })

  it('gives an MCP call to the plugin with the longest matching name when names overlap', () => {
    const overlapping = { ...scope, pluginIds: ['review@m', 'review_x@m'] }
    const runs = [
      run({ plugins: ['review', 'review_x'] }),
      run({ plugins: ['review', 'review_x'] }),
      run({ plugins: ['review', 'review_x'], usage: { mcpServers: ['plugin_review_x_tool'] } })
    ]
    const tips = unusedPluginTips(report(runs), overlapping)
    expect(tips['review@m']).toEqual({ runs: 3 })
    expect(tips['review_x@m']).toBeUndefined()
  })

  it('tips an organization plugin too, since a profile can switch it off (#177)', () => {
    const runs = [1, 2, 3].map(() => run({ plugins: ['review', 'org'] }))
    expect(unusedPluginTips(report(runs), scope)['org@synced']).toEqual({ runs: 3 })
  })
})
