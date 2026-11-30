import { normalizeMcpServerKey, pluginNameOf } from '../loadout/claude-loadout-compare'

/** Fewer evaluable runs say too little: one quiet run is noise, not a pattern. */
export const MIN_RUNS_FOR_UNUSED_TIP = 3

export type UnusedPluginTip = { runs: number }

/** The part of a run report the tip reads; the full report is far larger than a panel answer may be. */
export type ProfileRunUsageSlice = {
  profileId: string
  ist: { plugins: string[] } | null
  usage: {
    skills: { name: string }[]
    subagents: { name: string }[]
    mcpServers: string[]
  } | null
}

const mcpPrefixOf = (pluginId: string): string =>
  `plugin_${normalizeMcpServerKey(pluginNameOf(pluginId))}_`

/**
 * Plugins offered in recent runs of this profile but never called. Slash commands and hooks leave
 * no trace in the log, so this is a hint ("no call detected"), not proof that nothing used them.
 */
export function unusedPluginTips(
  report: { runs: readonly ProfileRunUsageSlice[] },
  scope: {
    /** The profile's own id plus, for a copy, the id it was copied from. */
    profileIds: readonly string[]
    pluginIds: readonly string[]
    syncedIds: readonly string[]
  }
): Record<string, UnusedPluginTip> {
  const runs = report.runs.filter(
    (run) => scope.profileIds.includes(run.profileId) && run.ist !== null && run.usage !== null
  )
  // Longest prefix first, so `plugin_review_x_` is not taken for a call of `review`.
  const byPrefixLength = [...scope.pluginIds].sort(
    (a, b) => mcpPrefixOf(b).length - mcpPrefixOf(a).length
  )
  const tips: Record<string, UnusedPluginTip> = {}
  for (const id of scope.pluginIds) {
    if (scope.syncedIds.includes(id)) {
      continue
    }
    const name = pluginNameOf(id)
    const offered = runs.filter((run) => run.ist?.plugins.includes(name))
    if (offered.length < MIN_RUNS_FOR_UNUSED_TIP) {
      continue
    }
    const used = offered.some((run) => {
      const usage = run.usage
      if (!usage) {
        return false
      }
      return (
        usage.skills.some((entry) => entry.name.startsWith(`${name}:`)) ||
        usage.subagents.some((entry) => entry.name.startsWith(`${name}:`)) ||
        usage.mcpServers.some(
          (key) => byPrefixLength.find((other) => key.startsWith(mcpPrefixOf(other))) === id
        )
      )
    })
    if (!used) {
      tips[id] = { runs: offered.length }
    }
  }
  return tips
}
