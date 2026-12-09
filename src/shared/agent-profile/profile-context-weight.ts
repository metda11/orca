import type {
  ClaudePluginInventory,
  ClaudePluginInventoryEntry
} from '../claude-plugins/claude-plugin-inventory'
import type { ClaudeAgentProfile } from './agent-profile-types'

/** Rough share of one MCP server's tool schemas; the CLI does not count them before a session runs. */
export const ESTIMATED_TOKENS_PER_MCP_SERVER = 3000

/** `claude plugin details` always-on tokens per plugin id; absent while the measurement is pending. */
export type PluginAlwaysOnMeasurements = Record<string, number | undefined>

/** `account`: the account's own servers from `.claude.json` (user or local scope, #179). */
export type ProfileMcpServerSource = 'profile' | 'plugin' | 'workspace' | 'account'

export type ProfileContextWeight = {
  /** Plugin skill/agent listings as `claude plugin details` projects them. */
  measured: {
    tokens: number
    plugins: { id: string; tokens: number }[]
  }
  /** MCP tool schemas: a flat per-server guess, never a measurement. */
  estimated: {
    tokens: number
    mcpServers: { name: string; source: ProfileMcpServerSource; tokens: number }[]
  }
  /** Active plugins whose measurement has not arrived; `measured.tokens` is a lower bound while any remain. */
  pending: string[]
  /** `enabledPlugins` ids that are not installed for this account. */
  unknownPlugins: string[]
  /** `pluginDirs` carry no id for the CLI to measure. */
  unmeasuredPluginDirs: number
}

/** The part of the inventory weighing reads; the editor passes this slice to stay under the plugin request size limit. */
export type WeighableInventory = {
  plugins: Pick<
    ClaudePluginInventoryEntry,
    'id' | 'name' | 'scope' | 'enabled' | 'required' | 'mcpServers'
  >[]
  workspaceMcpServers: ClaudePluginInventory['workspaceMcpServers']
  accountMcpServers?: ClaudePluginInventory['accountMcpServers']
  /** Only the editor reads it: which workspace servers it may offer for a copy. */
  approvedWorkspaceMcpServers?: ClaudePluginInventory['approvedWorkspaceMcpServers']
}

/**
 * Whether a profile start loads this plugin. With a list, exactly the plugins it names load: the
 * profile's `settings.json` sets those true and every other installed plugin false, org-synced
 * ones included (#177, claude-profile-launch-args.ts). Without a list Claude's own settings decide
 * about every plugin. An org plugin marked `required` loads either way (#179).
 */
export function profileLoadsPlugin(
  chosen: ReadonlySet<string> | null,
  plugin: Pick<ClaudePluginInventoryEntry, 'id' | 'enabled' | 'required'>
): boolean {
  if (plugin.required) {
    return true
  }
  return chosen ? chosen.has(plugin.id) : plugin.enabled
}

/**
 * What a profile start loads before the first prompt. Pure, so flipping a switch in the editor
 * recomputes it from the same inventory and measurements without a new start.
 */
export function weighProfileContext(
  profile: Pick<ClaudeAgentProfile, 'enabledPlugins' | 'pluginDirs' | 'mcpServers'>,
  inventory: WeighableInventory,
  measurements: PluginAlwaysOnMeasurements
): ProfileContextWeight {
  const chosen = profile.enabledPlugins ? new Set(profile.enabledPlugins) : null
  const installed = new Set(inventory.plugins.map((plugin) => plugin.id))
  const active = inventory.plugins.filter((plugin) => profileLoadsPlugin(chosen, plugin))

  const measuredPlugins: ProfileContextWeight['measured']['plugins'] = []
  const pending: string[] = []
  for (const plugin of active) {
    const tokens = measurements[plugin.id]
    if (tokens === undefined) {
      pending.push(plugin.id)
    } else {
      measuredPlugins.push({ id: plugin.id, tokens })
    }
  }

  const servers: ProfileContextWeight['estimated']['mcpServers'] = []
  const seen = new Set<string>()
  const addServer = (name: string, source: ProfileMcpServerSource) => {
    if (!seen.has(name)) {
      seen.add(name)
      servers.push({ name, source, tokens: ESTIMATED_TOKENS_PER_MCP_SERVER })
    }
  }
  if (profile.mcpServers) {
    for (const name of Object.keys(profile.mcpServers)) {
      addServer(name, 'profile')
    }
  } else {
    for (const plugin of active) {
      for (const name of plugin.mcpServers) {
        addServer(`${plugin.name}:${name}`, 'plugin')
      }
    }
    for (const name of inventory.workspaceMcpServers) {
      addServer(name, 'workspace')
    }
    for (const server of inventory.accountMcpServers ?? []) {
      addServer(server.name, 'account')
    }
  }

  return {
    measured: {
      tokens: measuredPlugins.reduce((sum, plugin) => sum + plugin.tokens, 0),
      plugins: measuredPlugins
    },
    estimated: {
      tokens: servers.reduce((sum, server) => sum + server.tokens, 0),
      mcpServers: servers
    },
    pending,
    unknownPlugins: [...(chosen ?? [])].filter((id) => !installed.has(id)),
    unmeasuredPluginDirs: profile.pluginDirs?.length ?? 0
  }
}
