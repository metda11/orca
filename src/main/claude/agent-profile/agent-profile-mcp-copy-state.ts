// Finds profile servers whose copied config no longer matches its source (#120). The comparison
// runs here in main: the editor learns a server's name and source, never a config.
import type { ClaudeAgentProfile } from '../../../shared/agent-profile/agent-profile-types'
import type { ResolvedMcpServerConfig } from '../../../shared/agent-profile/editor/agent-profile-draft'
import type {
  AgentProfileMcpCopies,
  StaleMcpCopies,
  StaleMcpCopyKeys
} from '../../../shared/agent-profile/editor/agent-profile-editor-types'
import {
  mcpServerCandidates,
  type CandidateInventory,
  type McpServerSource
} from '../../../shared/agent-profile/editor/agent-profile-mcp-sources'
import { readClaudePluginInventory } from '../plugin-inventory/claude-plugin-inventory'
import { isHostFolder, resolveMcpServerSources } from './agent-profile-mcp-copy'

export type McpCopyStateDeps = {
  /** Plugins and workspace servers as the editor's weights read them for `cwd`. */
  readInventory: (cwd: string | null) => Promise<CandidateInventory>
  /** The config each source holds now, read the way a save copies it. */
  resolve: (
    sources: Readonly<Record<string, McpServerSource>>
  ) => Promise<Record<string, ResolvedMcpServerConfig>>
}

export const defaultMcpCopyStateDeps: McpCopyStateDeps = {
  readInventory: (cwd) => readClaudePluginInventory({ accountHomePath: null, cwd }),
  resolve: (sources) => resolveMcpServerSources(sources)
}

/** Key order does not count; array order does (arguments). */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonical)
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, item]) => [key, canonical(item)])
    )
  }
  return value
}

export function sameMcpServerConfig(a: unknown, b: unknown): boolean {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b))
}

const recordOf = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

/** The top-level keys whose value differs, added and removed ones included, sorted. Names only. */
export function changedMcpConfigKeys(copy: unknown, source: unknown): string[] {
  const a = recordOf(copy)
  const b = recordOf(source)
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .filter((key) => !sameMcpServerConfig(a[key], b[key]))
    .sort()
}

/**
 * Per profile id, the servers whose stored config differs from what the source the editor offers
 * under the same name holds now (a plugin update, a new synced `~gN` folder, a changed `.mcp.json`),
 * with that source. The source is found by the editor's own rule (`mcpServerCandidates`, so a
 * workspace server only once approved in Claude for `cwd`) and read the way a save copies it; a
 * server without a readable source is not reported. Names, sources and the names of the keys that
 * differ (#151), never a config.
 */
export async function findStaleMcpCopies(
  profiles: readonly Pick<ClaudeAgentProfile, 'id' | 'mcpServers'>[],
  cwd: string | null,
  deps: McpCopyStateDeps = defaultMcpCopyStateDeps
): Promise<Required<AgentProfileMcpCopies>> {
  const none = { stale: {}, changedKeys: {} }
  const names = new Set(profiles.flatMap((profile) => Object.keys(profile.mcpServers ?? {})))
  if (names.size === 0) {
    return none
  }
  // A WSL folder is another system's view; the save would not read it either.
  const folder = cwd !== null && isHostFolder(cwd) ? cwd : null
  const offered = new Map<string, McpServerSource>()
  for (const { name, source } of mcpServerCandidates(await deps.readInventory(folder), folder)) {
    // The first entry of a name wins, as in the editor's list.
    if (names.has(name) && !offered.has(name)) {
      offered.set(name, source)
    }
  }
  if (offered.size === 0) {
    return none
  }
  const current = await deps.resolve(Object.fromEntries(offered))
  const stale: StaleMcpCopies = {}
  const changedKeys: StaleMcpCopyKeys = {}
  for (const profile of profiles) {
    const servers: Record<string, McpServerSource> = {}
    const keys: Record<string, string[]> = {}
    for (const [name, config] of Object.entries(profile.mcpServers ?? {})) {
      const source = offered.get(name)
      const read = current[name]
      if (source && read?.ok && !sameMcpServerConfig(config, read.config)) {
        servers[name] = source
        keys[name] = changedMcpConfigKeys(config, read.config)
      }
    }
    if (Object.keys(servers).length > 0) {
      stale[profile.id] = servers
      changedKeys[profile.id] = keys
    }
  }
  return { stale, changedKeys }
}
