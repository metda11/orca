import {
  ESTIMATED_TOKENS_PER_MCP_SERVER,
  weighProfileContext,
  type ProfileContextWeight
} from '../profile-context-weight'
import { togglePluginInDraft, weighableProfile } from './agent-profile-draft'
import type { AgentProfileDraft, ProfileWeightReading } from './agent-profile-editor-types'

export type PluginMeasurementStatus = 'measured' | 'measuring' | 'failed' | 'none'

export type PluginSwitchRow = {
  id: string
  name: string
  on: boolean
  /** Organization-synced: loads whatever the profile says, so the switch cannot move. */
  locked: boolean
  notInstalled: boolean
  status: PluginMeasurementStatus
  /** Tokens the plugin adds when on; null while it is not measured, which is not the same as 0. */
  measuredDelta: number | null
  /** MCP servers the plugin brings, at the flat per-server guess. */
  estimatedDelta: number
}

export type McpSwitchRow = {
  name: string
  source: 'profile' | 'plugin' | 'workspace'
  on: boolean
  /** Only the profile's own servers, and only while the MCP scope is strict. */
  switchable: boolean
  estimatedDelta: number
}

export type ProfileEditorSwitchRows = {
  plugins: PluginSwitchRow[]
  mcp: McpSwitchRow[]
  strict: { on: boolean; estimatedWithStrict: number; estimatedWithoutStrict: number }
}

export function pluginMeasurementStatus(
  id: string,
  reading: Pick<ProfileWeightReading, 'measurements' | 'pending' | 'failed'>
): PluginMeasurementStatus {
  if (reading.measurements[id] !== undefined) {
    return 'measured'
  }
  if (reading.pending.includes(id)) {
    return 'measuring'
  }
  return reading.failed.includes(id) ? 'failed' : 'none'
}

function weigh(draft: AgentProfileDraft, reading: ProfileWeightReading): ProfileContextWeight {
  return weighProfileContext(weighableProfile(draft), reading.inventory, reading.measurements)
}

/** Draft with MCP scope strict (profile servers only) or not, as the strict switch would leave it. */
function withStrict(draft: AgentProfileDraft, strict: boolean): AgentProfileDraft {
  return {
    ...draft,
    mcpServerNames: strict ? (draft.mcpServerNames ?? [...draft.profileMcpServerNames]) : null
  }
}

function pluginRows(draft: AgentProfileDraft, reading: ProfileWeightReading): PluginSwitchRow[] {
  const { plugins } = reading.inventory
  const rows = plugins.map((plugin): PluginSwitchRow => {
    const status = pluginMeasurementStatus(plugin.id, reading)
    const locked = plugin.scope === 'synced'
    const chosen = draft.enabledPlugins
    const on = locked || (chosen ? chosen.includes(plugin.id) : plugin.enabled)
    const withPlugin = weigh(
      togglePluginInDraft(draft, reading.inventory, plugin.id, true),
      reading
    )
    // A locked plugin has no off state to compare with: it adds its whole weight.
    const without = locked
      ? null
      : weigh(togglePluginInDraft(draft, reading.inventory, plugin.id, false), reading)
    const strict = draft.mcpServerNames !== null
    const deltaOf = (pick: (weight: ProfileContextWeight) => number): number =>
      without ? pick(withPlugin) - pick(without) : 0
    return {
      id: plugin.id,
      name: plugin.name,
      on,
      locked,
      notInstalled: false,
      status,
      measuredDelta:
        status !== 'measured'
          ? null
          : locked
            ? (reading.measurements[plugin.id] ?? 0)
            : deltaOf((weight) => weight.measured.tokens),
      estimatedDelta: locked
        ? strict
          ? 0
          : lockedServerEstimate(withPlugin, plugin.name)
        : deltaOf((weight) => weight.estimated.tokens)
    }
  })
  const installed = new Set(plugins.map((plugin) => plugin.id))
  for (const id of draft.enabledPlugins ?? []) {
    if (!installed.has(id)) {
      rows.push({
        id,
        name: id,
        on: true,
        locked: false,
        notInstalled: true,
        status: 'none',
        measuredDelta: 0,
        estimatedDelta: 0
      })
    }
  }
  return rows
}

function lockedServerEstimate(weight: ProfileContextWeight, pluginName: string): number {
  return weight.estimated.mcpServers
    .filter((server) => server.source === 'plugin' && server.name.startsWith(`${pluginName}:`))
    .reduce((sum, server) => sum + server.tokens, 0)
}

function mcpRows(draft: AgentProfileDraft, reading: ProfileWeightReading): McpSwitchRow[] {
  const strict = draft.mcpServerNames !== null
  const chosen = new Set(draft.mcpServerNames ?? [])
  const rows: McpSwitchRow[] = draft.profileMcpServerNames.map((name) => ({
    name,
    source: 'profile',
    on: strict && chosen.has(name),
    switchable: strict,
    estimatedDelta: strict && chosen.has(name) ? ESTIMATED_TOKENS_PER_MCP_SERVER : 0
  }))
  const defaults = weigh(withStrict(draft, false), reading).estimated.mcpServers
  for (const server of defaults) {
    rows.push({
      name: server.name,
      source: server.source,
      on: !strict,
      switchable: false,
      estimatedDelta: strict ? 0 : server.tokens
    })
  }
  return rows
}

/** One row per switch with what it adds, measured and estimated kept apart. Pure: no request per flip. */
export function profileEditorSwitchRows(
  draft: AgentProfileDraft,
  reading: ProfileWeightReading
): ProfileEditorSwitchRows {
  return {
    plugins: pluginRows(draft, reading),
    mcp: mcpRows(draft, reading),
    strict: {
      on: draft.mcpServerNames !== null,
      estimatedWithStrict: weigh(withStrict(draft, true), reading).estimated.tokens,
      estimatedWithoutStrict: weigh(withStrict(draft, false), reading).estimated.tokens
    }
  }
}
