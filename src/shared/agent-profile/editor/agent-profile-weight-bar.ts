import { ESTIMATED_TOKENS_PER_MCP_SERVER, weighProfileContext } from '../profile-context-weight'
import { weighableProfile } from './agent-profile-draft'
import type { AgentProfileDraft, ProfileWeightReading } from './agent-profile-editor-types'

export type ProfileWeightBar = {
  /** Plugin tokens as the CLI projects them. */
  measured: number
  /** MCP servers at the flat per-server guess. */
  estimated: number
  /** Some active plugin is still being measured: `measured` is a lower bound. */
  atLeast: boolean
  /** Share of "every switch on, MCP scope not strict", 0 to 100. */
  percent: number
  /** Active plugins whose measurement failed; they add nothing to `measured`. */
  failedPlugins: string[]
  unmeasuredPluginDirs: number
  unknownPlugins: string[]
}

/** The total bar. Pure over the draft and the reading, so a switch moves it without a request. */
export function profileWeightBar(
  draft: AgentProfileDraft,
  reading: ProfileWeightReading
): ProfileWeightBar {
  const weigh = (target: AgentProfileDraft) =>
    weighProfileContext(weighableProfile(target), reading.inventory, reading.measurements)
  const current = weigh(draft)
  // Why: an org-synced plugin has no switch. Naming it would load one that Claude's own settings
  // switch off, which no switch can reach, so the maximum leaves it to profileLoadsPlugin.
  const everything = weigh({
    ...draft,
    enabledPlugins: [
      ...new Set([
        ...(draft.enabledPlugins ?? []),
        ...reading.inventory.plugins
          .filter((plugin) => plugin.scope !== 'synced')
          .map((plugin) => plugin.id)
      ])
    ],
    mcpServerNames: null
  })
  const maximum =
    everything.measured.tokens +
    everything.estimated.tokens +
    draft.profileMcpServerNames.length * ESTIMATED_TOKENS_PER_MCP_SERVER
  const total = current.measured.tokens + current.estimated.tokens
  return {
    measured: current.measured.tokens,
    estimated: current.estimated.tokens,
    atLeast: current.pending.some((id) => reading.pending.includes(id)),
    percent: maximum <= 0 ? 0 : Math.min(100, Math.max(0, Math.round((total / maximum) * 100))),
    failedPlugins: current.pending.filter((id) => reading.failed.includes(id)),
    unmeasuredPluginDirs: current.unmeasuredPluginDirs,
    unknownPlugins: current.unknownPlugins
  }
}
