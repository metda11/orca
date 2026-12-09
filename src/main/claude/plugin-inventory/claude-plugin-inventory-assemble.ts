// Turns resolved sources into inventory entries by reading each plugin's folder through a file view,
// so the host's disk and a WSL snapshot share one reading.
import { parseJsonObject } from '../../../shared/workspace-setup/setup-script-import-parsers'
import type {
  ClaudePluginInventory,
  ClaudePluginInventoryEntry
} from '../../../shared/claude-plugins/claude-plugin-inventory'
import {
  accountMcpServers,
  qualifyClaudePluginDependencies,
  resolveClaudePluginInventory,
  type ClaudePluginInventorySources
} from './claude-plugin-inventory-resolution'
import { mcpServerNames, readClaudePluginFolder } from './claude-plugin-contents'
import { approvedMcpjsonServers } from './claude-mcpjson-approval'
import type { PluginFolderFs } from './claude-plugin-folder-fs'

export async function assembleClaudePluginInventory(args: {
  sources: ClaudePluginInventorySources
  cwd: string | null
  fs: PluginFolderFs
}): Promise<ClaudePluginInventory> {
  const { sources, cwd, fs } = args
  const plugins = await Promise.all(
    resolveClaudePluginInventory(sources, cwd, fs.path).map(
      async (plugin): Promise<ClaudePluginInventoryEntry> => {
        // A directory marketplace's plugin runs from its source folder; the cache copy is the fallback.
        const sourceRead = plugin.sourceFolder
          ? await readClaudePluginFolder(plugin.sourceFolder, fs)
          : null
        const fromSource = sourceRead !== null && sourceRead.problem !== 'missing-folder'
        const folder = fromSource
          ? sourceRead
          : await readClaudePluginFolder(plugin.installPath, fs)
        const manifest = folder.manifest
        const manifestName =
          typeof manifest?.name === 'string' && manifest.name ? manifest.name : null
        const version =
          plugin.version ?? (typeof manifest?.version === 'string' ? manifest.version : undefined)
        return {
          id: plugin.id,
          name: manifestName ?? plugin.name,
          marketplace: plugin.marketplace,
          scope: plugin.scope,
          enabled: plugin.enabled,
          ...(plugin.required ? { required: true as const } : {}),
          installPath: plugin.installPath,
          ...(fromSource && plugin.sourceFolder ? { sourceFolder: plugin.sourceFolder } : {}),
          ...(version ? { version } : {}),
          ...(typeof manifest?.description === 'string'
            ? { description: manifest.description }
            : {}),
          dependencies: qualifyClaudePluginDependencies(manifest?.dependencies, plugin.marketplace),
          ...folder.contents,
          ...(folder.problem ? { problem: folder.problem } : {})
        }
      }
    )
  )
  const workspaceMcpServers = cwd
    ? mcpServerNames(parseJsonObject(await fs.readText(fs.path.join(cwd, '.mcp.json'))))
    : []
  // Settings come as user, project, local; whether git tracks the local file, only the save checks.
  const [user = null, project = null, local = null] = sources.settings
  const approvedWorkspaceMcpServers = approvedMcpjsonServers(workspaceMcpServers, [
    { text: user, canApprove: true },
    ...(sources.managedSettings ?? []).map((text) => ({ text, canApprove: true })),
    { text: project, canApprove: false },
    { text: local, canApprove: true }
  ])
  return {
    configDir: sources.configDir,
    cwd,
    plugins,
    workspaceMcpServers,
    approvedWorkspaceMcpServers,
    accountMcpServers: accountMcpServers(sources.globalConfig, cwd),
    readAt: Date.now()
  }
}
