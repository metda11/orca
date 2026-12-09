/** Where Claude found a plugin: an install record's scope, or the org sync of the signed-in account. */
export type ClaudePluginInventoryScope = 'user' | 'project' | 'local' | 'synced'

/** What one plugin folder brings; names are the plugin's own, without the `<plugin>:` namespace. */
export type ClaudePluginContents = {
  skills: string[]
  agents: string[]
  commands: string[]
  mcpServers: string[]
}

export type ClaudePluginInventoryEntry = ClaudePluginContents & {
  /** `<name>@<marketplace>`, as in `enabledPlugins` and `claude plugin list`. */
  id: string
  /** The manifest name Claude namespaces skills and servers by. */
  name: string
  marketplace: string
  scope: ClaudePluginInventoryScope
  /** Loads in a session; a `required` plugin always does, whatever the settings say. */
  enabled: boolean
  /**
   * Org-synced with `installationPreference: 'required'` in the account's synced `manifest.json`:
   * Claude loads it whatever `enabledPlugins` says, a profile's `false` included (#179).
   */
  required?: true
  version?: string
  description?: string
  installPath: string
  /**
   * The folder Claude reads and runs the plugin from when that is not `installPath` (a directory
   * marketplace's own folder); `${CLAUDE_PLUGIN_ROOT}` points there.
   */
  sourceFolder?: string
  /** Declared plugin ids, qualified the way the CLI resolves them (bare = own marketplace). */
  dependencies: string[]
  /** Set when the folder or its manifest could not be read; contents are then empty. */
  problem?: 'missing-folder' | 'unreadable-manifest'
}

export type ClaudeAccountMcpServer = { name: string; scope: 'user' | 'local' }

export type ClaudePluginInventory = {
  /** The Claude config folder the inventory was read from (the account's `CLAUDE_CONFIG_DIR`). */
  configDir: string
  cwd: string | null
  /** Set for a WSL workspace: `configDir`, `cwd` and every `installPath` are then that distro's Linux paths. */
  wslDistro?: string
  plugins: ClaudePluginInventoryEntry[]
  /** Servers of the workspace's `.mcp.json`, which every session there loads besides the plugins. */
  workspaceMcpServers: string[]
  /**
   * The part of `workspaceMcpServers` the user approved in Claude for this folder, from the user's
   * and the folder's local settings (none rejected anywhere); the repository's shared settings
   * cannot approve. Missing: none. The profile editor offers only these for a copy.
   */
  approvedWorkspaceMcpServers?: string[]
  /**
   * Servers the account's global config (`.claude.json`) adds besides plugins and `.mcp.json`:
   * `user` from its `mcpServers`, `local` from the entry of this folder under `projects` (#179).
   * A session without a strict MCP scope loads them. Missing: none read.
   */
  accountMcpServers?: ClaudeAccountMcpServer[]
  readAt: number
}
