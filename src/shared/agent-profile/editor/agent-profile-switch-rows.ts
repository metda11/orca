import {
  ESTIMATED_TOKENS_PER_MCP_SERVER,
  profileLoadsPlugin,
  weighProfileContext,
  type ProfileContextWeight
} from '../profile-context-weight'
import { togglePluginInDraft, weighableProfile } from './agent-profile-draft'
import type { AgentProfileDraft, ProfileWeightReading } from './agent-profile-editor-types'
import {
  mcpServerCandidates,
  unapprovedWorkspaceMcpServers,
  type McpServerCandidate,
  type McpServerSourceKind
} from './agent-profile-mcp-sources'

export type PluginMeasurementStatus = 'measured' | 'measuring' | 'failed' | 'none'

export type PluginSwitchRow = {
  id: string
  name: string
  on: boolean
  /**
   * Organization-synced: a profile leaves it to Claude's own settings, so the switch cannot move;
   * `on` is false while those settings switch it off (it then adds nothing).
   */
  locked: boolean
  /** Locked and switched off in Claude's own settings, but on because this profile names it. */
  onByProfile: boolean
  notInstalled: boolean
  status: PluginMeasurementStatus
  /** Tokens the plugin adds when on; null while it is not measured, which is not the same as 0. */
  measuredDelta: number | null
  /** MCP servers the plugin brings, at the flat per-server guess. */
  estimatedDelta: number
}

export type McpSwitchRow = {
  /** The server's name; in strict mode also its key in the profile (a plugin's server as `plugin_<plugin>_<server>`). */
  name: string
  /** `new`: typed into the editor's form, not saved yet. */
  source: 'profile' | McpServerSourceKind
  on: boolean
  /** Only while the MCP scope is strict; a workspace, plugin or new server is copied into the profile on save. */
  switchable: boolean
  /**
   * A workspace server the user has not approved in Claude for that folder: offered for no copy (an
   * earlier pick can only be switched off) and refused by main on save.
   */
  unapproved?: true
  /**
   * One of the profile's own servers whose stored copy differs from what its source holds now (main
   * compared them, #120); only while strict.
   */
  stale?: true
  /** The save copies this own server again from its source (while it stays switched on). */
  recopy?: true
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
  const chosen = draft.enabledPlugins ? new Set(draft.enabledPlugins) : null
  const rows = plugins.map((plugin): PluginSwitchRow => {
    const status = pluginMeasurementStatus(plugin.id, reading)
    const locked = plugin.scope === 'synced'
    const on = profileLoadsPlugin(chosen, plugin)
    const onByProfile = locked && on && !plugin.enabled
    const row = {
      id: plugin.id,
      name: plugin.name,
      on,
      locked,
      onByProfile,
      notInstalled: false,
      status
    }
    // Switched off in Claude's own settings: the profile leaves it there, so it adds nothing.
    if (locked && !on) {
      return { ...row, measuredDelta: 0, estimatedDelta: 0 }
    }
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
      ...row,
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
        onByProfile: false,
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

/**
 * What the strict scope can take in besides the profile's own servers, in a stable order: new
 * servers, then the workspace's and the plugins' servers (a recorded pick keeps its source when the
 * workspace moved on), then picks no longer offered. The first entry of a name wins.
 */
export function strictMcpServerCandidates(
  draft: AgentProfileDraft,
  reading: Pick<ProfileWeightReading, 'inventory'>,
  workspaceCwd: string | null
): McpServerCandidate[] {
  const picks = Object.entries(draft.mcpServerSources ?? {}).map(([name, source]) => ({
    name,
    source
  }))
  const offered = mcpServerCandidates(reading.inventory, workspaceCwd).map(
    (candidate) => picks.find((pick) => pick.name === candidate.name) ?? candidate
  )
  const taken = new Set(draft.profileMcpServerNames)
  const candidates: McpServerCandidate[] = []
  for (const candidate of [
    ...picks.filter((pick) => pick.source.kind === 'new'),
    ...offered,
    ...picks
  ]) {
    if (!taken.has(candidate.name)) {
      taken.add(candidate.name)
      candidates.push(candidate)
    }
  }
  return candidates
}

function mcpRows(
  draft: AgentProfileDraft,
  reading: ProfileWeightReading,
  workspaceCwd: string | null,
  staleNames: readonly string[]
): McpSwitchRow[] {
  const strict = draft.mcpServerNames !== null
  const chosen = new Set(draft.mcpServerNames ?? [])
  const stale = new Set(strict ? staleNames : [])
  const recopy = new Set(strict ? (draft.mcpServerRecopy ?? []) : [])
  const rows: McpSwitchRow[] = draft.profileMcpServerNames.map((name) => ({
    name,
    source: 'profile',
    on: strict && chosen.has(name),
    switchable: strict,
    ...(stale.has(name) ? { stale: true as const } : {}),
    ...(recopy.has(name) ? { recopy: true as const } : {}),
    estimatedDelta: strict && chosen.has(name) ? ESTIMATED_TOKENS_PER_MCP_SERVER : 0
  }))
  if (strict) {
    // Only the folder the weights were read for: a pick from another folder is main's to check.
    const unapproved = new Set(workspaceCwd ? unapprovedWorkspaceMcpServers(reading.inventory) : [])
    const isUnapproved = (source: McpServerCandidate['source']): boolean =>
      source.kind === 'workspace' && source.cwd === workspaceCwd && unapproved.has(source.name)
    const listed = new Set(rows.map((row) => row.name))
    for (const { name, source } of strictMcpServerCandidates(draft, reading, workspaceCwd)) {
      const on = chosen.has(name)
      const blocked = isUnapproved(source)
      listed.add(name)
      rows.push({
        name,
        source: source.kind,
        on,
        switchable: !blocked || on,
        ...(blocked ? { unapproved: true as const } : {}),
        estimatedDelta: on ? ESTIMATED_TOKENS_PER_MCP_SERVER : 0
      })
    }
    for (const name of unapproved) {
      if (!listed.has(name)) {
        rows.push({
          name,
          source: 'workspace',
          on: false,
          switchable: false,
          unapproved: true,
          estimatedDelta: 0
        })
      }
    }
    return rows
  }
  const defaults = weigh(withStrict(draft, false), reading).estimated.mcpServers
  for (const server of defaults) {
    rows.push({
      name: server.name,
      source: server.source,
      on: true,
      switchable: false,
      estimatedDelta: server.tokens
    })
  }
  return rows
}

/**
 * One row per switch with what it adds, measured and estimated kept apart. Pure: no request per
 * flip. `workspaceCwd` is the folder the weights were read for; without it the workspace's servers
 * cannot be picked. `staleMcpNames` are the profile's own servers main found out of date.
 */
export function profileEditorSwitchRows(
  draft: AgentProfileDraft,
  reading: ProfileWeightReading,
  workspaceCwd: string | null = null,
  staleMcpNames: readonly string[] = []
): ProfileEditorSwitchRows {
  return {
    plugins: pluginRows(draft, reading),
    mcp: mcpRows(draft, reading, workspaceCwd, staleMcpNames),
    strict: {
      on: draft.mcpServerNames !== null,
      estimatedWithStrict: weigh(withStrict(draft, true), reading).estimated.tokens,
      estimatedWithoutStrict: weigh(withStrict(draft, false), reading).estimated.tokens
    }
  }
}
