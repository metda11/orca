import type { ClaudePluginInventory } from '../claude-plugins/claude-plugin-inventory'
import type { AgentProfileCatalogEntry, AgentProfileOrigin } from './agent-profile-catalog'
import { agentProfileDisplayFields } from './agent-profile-display'
import type { ClaudeAgentProfile, ClaudeProfilePermissionMode } from './agent-profile-types'
import {
  weighProfileContext,
  type PluginAlwaysOnMeasurements,
  type ProfileContextWeight
} from './profile-context-weight'

export type AgentProfileCardReading = {
  inventory: Pick<ClaudePluginInventory, 'plugins' | 'workspaceMcpServers'>
  measurements: PluginAlwaysOnMeasurements
}

export type AgentProfileCardPlugin = {
  id: string
  name: string
  description?: string
  skills: number
  agents: number
  commands: number
  /** Null while the measurement is pending. */
  tokens: number | null
  /** An org-synced plugin the profile cannot switch off. */
  locked: boolean
}

/**
 * What a profile card shows, as data and codes only (the words belong to the view). `null` marks
 * "not known yet", never "nothing": a card must not claim a profile switches nothing off before it knows.
 */
export type AgentProfileCardModel = {
  name: string | null
  origin: AgentProfileOrigin | null
  group?: string
  description?: string
  brings: {
    plugins: AgentProfileCardPlugin[] | null
    pluginDirs: number
    mcpServers: string[] | null
    model: string | null
    hasAppendSystemPrompt: boolean
  }
  switchesOff: {
    plugins: string[] | null
    mcp: string[] | null
    tools: string[]
  }
  weight: ProfileContextWeight | null
  permissions: {
    mode: ClaudeProfilePermissionMode | null
    allowedTools: string[]
    disallowedTools: string[]
    note?: string
  }
  unknownPlugins: string[]
}

/** `entry === null` is "no profile": the card then describes a plain start. */
export function describeAgentProfile(
  entry: AgentProfileCatalogEntry | null,
  reading: AgentProfileCardReading | null
): AgentProfileCardModel {
  const profile: ClaudeAgentProfile = entry?.profile ?? { id: '', name: '' }
  const display = entry ? agentProfileDisplayFields(entry) : {}
  const weight = reading
    ? weighProfileContext(profile, reading.inventory, reading.measurements)
    : null
  const installed = reading?.inventory.plugins ?? []
  const byId = new Map(installed.map((plugin) => [plugin.id, plugin]))

  const plugins = weight
    ? [
        ...weight.measured.plugins.map((p) => ({ id: p.id, tokens: p.tokens, locked: p.locked })),
        ...weight.pending.map((id) => ({ id, tokens: null, locked: false }))
      ].map((active): AgentProfileCardPlugin => {
        const plugin = byId.get(active.id)
        return {
          id: active.id,
          name: plugin?.name ?? active.id,
          ...(plugin?.description ? { description: plugin.description } : {}),
          skills: plugin?.skills.length ?? 0,
          agents: plugin?.agents.length ?? 0,
          commands: plugin?.commands.length ?? 0,
          tokens: active.tokens,
          locked: active.locked
        }
      })
    : null

  const strictMcp = profile.mcpServers !== undefined
  const chosen = profile.enabledPlugins ? new Set(profile.enabledPlugins) : null
  const pluginsOff = !chosen
    ? []
    : reading
      ? installed
          .filter((p) => p.enabled && p.scope !== 'synced' && !chosen.has(p.id))
          .map((p) => p.id)
      : null
  const mcpOff = !strictMcp
    ? []
    : reading
      ? [
          ...reading.inventory.workspaceMcpServers,
          ...installed
            .filter((p) => p.enabled)
            .flatMap((p) => p.mcpServers.map((server) => `${p.name}:${server}`))
        ]
      : null

  return {
    name: entry?.profile.name ?? null,
    origin: entry?.origin ?? null,
    ...(display.group ? { group: display.group } : {}),
    ...(display.description ? { description: display.description } : {}),
    brings: {
      plugins,
      pluginDirs: profile.pluginDirs?.length ?? 0,
      mcpServers: profile.mcpServers
        ? Object.keys(profile.mcpServers)
        : (weight?.estimated.mcpServers.map((server) => server.name) ?? null),
      model: profile.model ?? null,
      hasAppendSystemPrompt: Boolean(profile.appendSystemPrompt)
    },
    switchesOff: { plugins: pluginsOff, mcp: mcpOff, tools: profile.disallowedTools ?? [] },
    weight,
    permissions: {
      mode: profile.permissionMode ?? null,
      allowedTools: profile.allowedTools ?? [],
      disallowedTools: profile.disallowedTools ?? [],
      ...(display.permissionsNote ? { note: display.permissionsNote } : {})
    },
    unknownPlugins: weight?.unknownPlugins ?? []
  }
}
