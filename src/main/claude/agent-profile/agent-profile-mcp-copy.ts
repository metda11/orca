// Reads the configs the editor's MCP sources point at, so the save can copy them into the profile.
// Configs (which can hold tokens) are read and stored here in main; the editor only sends names.
import { isAbsolute, join } from 'node:path'
import type { ClaudeProfileMcpServer } from '../../../shared/agent-profile/agent-profile-types'
import type { ResolvedMcpServerConfig } from '../../../shared/agent-profile/editor/agent-profile-draft'
import {
  pluginMcpServerKey,
  type McpServerSource
} from '../../../shared/agent-profile/editor/agent-profile-mcp-sources'
import {
  checkNewMcpServerConfig,
  claudeConfigOfNewMcpServer,
  isSafeMcpServerName
} from '../../../shared/agent-profile/editor/agent-profile-new-mcp-server'
import type { ClaudePluginInventoryEntry } from '../../../shared/claude-plugins/claude-plugin-inventory'
import { parseWslUncPath } from '../../../shared/file-access/wsl-paths'
import { parseJsonObject } from '../../../shared/workspace-setup/setup-script-import-parsers'
import { readPluginMetadataFile } from '../../skills/discovery/plugin-skill-metadata'
import {
  mcpServerConfigs,
  readClaudePluginMcpConfigs
} from '../plugin-inventory/claude-plugin-contents'
import { readClaudePluginInventory } from '../plugin-inventory/claude-plugin-inventory'
import { isWorkspaceMcpServerApproved } from './agent-profile-mcp-approval'

type InventoryPlugin = Pick<
  ClaudePluginInventoryEntry,
  'id' | 'name' | 'installPath' | 'sourceFolder' | 'problem'
>

export type McpCopyDeps = {
  /** A small config file's text; null when it is missing or unreadable. */
  readText: (path: string) => Promise<string | null>
  /** The account's plugins as a session in `cwd` loads them (the editor weighs the same way). */
  readPlugins: (cwd: string | null) => Promise<readonly InventoryPlugin[]>
  /** A plugin's server configs by name, as written in its manifest and `.mcp.json`. */
  readPluginConfigs: (root: string) => Promise<Record<string, Record<string, unknown>>>
  /** Whether the user approved the workspace server in Claude for that folder. */
  isWorkspaceServerApproved: (cwd: string, name: string) => Promise<boolean>
}

export const defaultMcpCopyDeps: McpCopyDeps = {
  readText: readPluginMetadataFile,
  readPlugins: async (cwd) =>
    (await readClaudePluginInventory({ accountHomePath: null, cwd })).plugins,
  readPluginConfigs: (root) => readClaudePluginMcpConfigs(root),
  isWorkspaceServerApproved: (cwd, name) => isWorkspaceMcpServerApproved(cwd, name)
}

const UNKNOWN: ResolvedMcpServerConfig = { ok: false, reason: 'unknown_mcp_server' }
const INVALID: ResolvedMcpServerConfig = { ok: false, reason: 'invalid_mcp_server' }
const UNAPPROVED: ResolvedMcpServerConfig = { ok: false, reason: 'unapproved_mcp_server' }
const PLUGIN_ROOT = /\$\{CLAUDE_PLUGIN_ROOT\}/g

/** A folder on this host: a WSL path is another system's view, whose files the start does not see this way. */
export function isHostFolder(cwd: string): boolean {
  return isAbsolute(cwd) && parseWslUncPath(cwd) === null
}

/**
 * Claude fills `${CLAUDE_PLUGIN_ROOT}` only for a server it loads from the plugin. The copy gets
 * the folder written in, a snapshot that goes stale when the plugin moves (an update or a new
 * synced generation); the preflight then reports the missing script.
 */
function fillPluginRoot(value: unknown, root: string): unknown {
  if (typeof value === 'string') {
    return value.replace(PLUGIN_ROOT, () => root)
  }
  if (Array.isArray(value)) {
    return value.map((item) => fillPluginRoot(item, root))
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, fillPluginRoot(item, root)])
    )
  }
  return value
}

function withPluginRoot(config: ClaudeProfileMcpServer, root: string): ClaudeProfileMcpServer {
  return Object.fromEntries(
    Object.entries(config).map(([key, value]) => [key, fillPluginRoot(value, root)])
  )
}

const found = (config: ClaudeProfileMcpServer): ResolvedMcpServerConfig => ({
  ok: true,
  config: structuredClone(config)
})

async function resolveOne(
  name: string,
  source: McpServerSource,
  deps: McpCopyDeps,
  plugins: (cwd: string | null) => Promise<readonly InventoryPlugin[]>
): Promise<ResolvedMcpServerConfig> {
  if (source.kind === 'new') {
    const config = checkNewMcpServerConfig(source.config)
    return isSafeMcpServerName(name) && config ? found(claudeConfigOfNewMcpServer(config)) : INVALID
  }
  if (source.cwd !== null && !isHostFolder(source.cwd)) {
    return UNKNOWN
  }
  if (source.kind === 'workspace') {
    if (name !== source.name || source.cwd === null) {
      return UNKNOWN
    }
    const configs = mcpServerConfigs(
      parseJsonObject(await deps.readText(join(source.cwd, '.mcp.json')))
    )
    if (!Object.hasOwn(configs, name)) {
      return UNKNOWN
    }
    // A profile starts in every workspace: a repository's server gets in only by the user's approval.
    return (await deps.isWorkspaceServerApproved(source.cwd, name))
      ? found(configs[name])
      : UNAPPROVED
  }
  const plugin = (await plugins(source.cwd)).find((entry) => entry.id === source.pluginId)
  if (
    !plugin ||
    plugin.problem === 'missing-folder' ||
    pluginMcpServerKey(plugin.name, source.server) !== name
  ) {
    return UNKNOWN
  }
  const root = plugin.sourceFolder ?? plugin.installPath
  const configs = await deps.readPluginConfigs(root)
  if (!Object.hasOwn(configs, source.server)) {
    return UNKNOWN
  }
  return found(withPluginRoot(configs[source.server], root))
}

/**
 * The config each source points at now, by profile key. A source that cannot be read answers
 * `unknown_mcp_server`, a workspace server the user has not approved in Claude for that folder (or
 * rejected) `unapproved_mcp_server`, a new server's config that breaks the editor's rules (a value
 * in `env` or `headers` that is not a `${VAR}` reference, credentials in the URL) `invalid_mcp_server`.
 */
export async function resolveMcpServerSources(
  sources: Readonly<Record<string, McpServerSource>>,
  deps: McpCopyDeps = defaultMcpCopyDeps
): Promise<Record<string, ResolvedMcpServerConfig>> {
  const inventories = new Map<string | null, Promise<readonly InventoryPlugin[]>>()
  const plugins = (cwd: string | null) => {
    let read = inventories.get(cwd)
    if (!read) {
      read = deps.readPlugins(cwd)
      inventories.set(cwd, read)
    }
    return read
  }
  const entries = await Promise.all(
    Object.entries(sources).map(async ([name, source]) => {
      const resolved = await resolveOne(name, source, deps, plugins).catch(() => UNKNOWN)
      return [name, resolved] as const
    })
  )
  return Object.fromEntries(entries)
}
