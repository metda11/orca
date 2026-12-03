import type { WeighableInventory } from '../profile-context-weight'
import { checkNewMcpServerConfig, type NewMcpServerConfig } from './agent-profile-new-mcp-server'

/**
 * Where the config of a server comes from that the base profile does not hold. The panel names the
 * source, main copies the config into the profile on save (a snapshot: later changes to the
 * workspace `.mcp.json` or the plugin do not reach it), so configs with tokens never leave main.
 * `cwd` is the workspace folder the server was picked in, as the weights were read for it.
 */
export type McpServerSource =
  | { kind: 'workspace'; cwd: string; name: string }
  | { kind: 'plugin'; cwd: string | null; pluginId: string; server: string }
  | { kind: 'new'; config: NewMcpServerConfig }

export type McpServerSourceKind = McpServerSource['kind']

export type McpServerCandidate = { name: string; source: McpServerSource }

/**
 * The profile key of a plugin's server. Claude names a plugin's server `plugin:<plugin>:<server>`
 * and its tools `mcp__plugin_<plugin>_<server>__<tool>`; this key gives the copy the same tool
 * names, so permission rules and skills that name those tools keep matching.
 */
export function pluginMcpServerKey(pluginName: string, server: string): string {
  return `plugin_${pluginName}_${server}`.replace(/[^A-Za-z0-9_-]/g, '_')
}

export type CandidateInventory = Pick<
  WeighableInventory,
  'plugins' | 'workspaceMcpServers' | 'approvedWorkspaceMcpServers'
>

/**
 * The workspace servers the user has not approved in Claude for that folder (or rejected): the
 * editor shows them but offers no copy, and main refuses one on save.
 */
export function unapprovedWorkspaceMcpServers(inventory: CandidateInventory): string[] {
  const approved = new Set(inventory.approvedWorkspaceMcpServers ?? [])
  return inventory.workspaceMcpServers.filter((name) => !approved.has(name))
}

/**
 * The workspace and plugin servers the strict scope can take in, keyed as they would be stored. A
 * workspace server only once the user approved it in Claude for that folder: a repository's own
 * `.mcp.json` must not reach a profile that starts in every workspace.
 */
export function mcpServerCandidates(
  inventory: CandidateInventory,
  workspaceCwd: string | null
): McpServerCandidate[] {
  const candidates: McpServerCandidate[] = []
  if (workspaceCwd) {
    const unapproved = new Set(unapprovedWorkspaceMcpServers(inventory))
    for (const name of inventory.workspaceMcpServers) {
      if (!unapproved.has(name)) {
        candidates.push({ name, source: { kind: 'workspace', cwd: workspaceCwd, name } })
      }
    }
  }
  for (const plugin of inventory.plugins) {
    for (const server of plugin.mcpServers) {
      candidates.push({
        name: pluginMcpServerKey(plugin.name, server),
        source: { kind: 'plugin', cwd: workspaceCwd, pluginId: plugin.id, server }
      })
    }
  }
  return candidates
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isName = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 300

const isPath = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 4096

/** Shape check of one source as the save receives it; a new server's config gets the strict check. */
export function parseMcpServerSource(value: unknown): McpServerSource | null {
  if (!isRecord(value)) {
    return null
  }
  const keys = Object.keys(value)
  if (value.kind === 'workspace') {
    return keys.length === 3 && isPath(value.cwd) && isName(value.name)
      ? { kind: 'workspace', cwd: value.cwd, name: value.name }
      : null
  }
  if (value.kind === 'plugin') {
    return keys.length === 4 &&
      (value.cwd === null || isPath(value.cwd)) &&
      isName(value.pluginId) &&
      isName(value.server)
      ? { kind: 'plugin', cwd: value.cwd, pluginId: value.pluginId, server: value.server }
      : null
  }
  if (value.kind === 'new' && keys.length === 2) {
    const config = checkNewMcpServerConfig(value.config)
    return config ? { kind: 'new', config } : null
  }
  return null
}

/** The workspace folders a set of sources reads from, so the worker can check each is one Orca has open. */
export function mcpSourceFolders(sources: Readonly<Record<string, McpServerSource>>): string[] {
  const folders = new Set<string>()
  for (const source of Object.values(sources)) {
    if (source.kind !== 'new' && source.cwd !== null) {
      folders.add(source.cwd)
    }
  }
  return [...folders]
}
