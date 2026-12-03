// Finds profile servers whose copied config no longer matches its source (#120). The comparison
// runs here in main: the editor learns a server's name and source, never a config.
import type { ClaudeAgentProfile } from '../../../shared/agent-profile/agent-profile-types'
import type { ResolvedMcpServerConfig } from '../../../shared/agent-profile/editor/agent-profile-draft'
import type { StaleMcpCopies } from '../../../shared/agent-profile/editor/agent-profile-editor-types'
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

/**
 * Per profile id, the servers whose stored config differs from what the source the editor offers
 * under the same name holds now (a plugin update, a new synced `~gN` folder, a changed `.mcp.json`),
 * with that source. The source is found by the editor's own rule (`mcpServerCandidates`, so a
 * workspace server only once approved in Claude for `cwd`) and read the way a save copies it; a
 * server without a readable source is not reported. Names and sources only, never a config.
 */
export async function findStaleMcpCopies(
  profiles: readonly Pick<ClaudeAgentProfile, 'id' | 'mcpServers'>[],
  cwd: string | null,
  deps: McpCopyStateDeps = defaultMcpCopyStateDeps
): Promise<StaleMcpCopies> {
  const names = new Set(profiles.flatMap((profile) => Object.keys(profile.mcpServers ?? {})))
  if (names.size === 0) {
    return {}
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
    return {}
  }
  const current = await deps.resolve(Object.fromEntries(offered))
  const stale: StaleMcpCopies = {}
  for (const profile of profiles) {
    const servers: Record<string, McpServerSource> = {}
    for (const [name, config] of Object.entries(profile.mcpServers ?? {})) {
      const source = offered.get(name)
      const read = current[name]
      if (source && read?.ok && !sameMcpServerConfig(config, read.config)) {
        servers[name] = source
      }
    }
    if (Object.keys(servers).length > 0) {
      stale[profile.id] = servers
    }
  }
  return stale
}
