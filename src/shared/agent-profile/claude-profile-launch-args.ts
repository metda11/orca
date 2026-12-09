import type { ClaudeAgentProfile, ClaudeProfilePermissionMode } from './agent-profile-types'
import type { InstalledPluginRef } from './loadout/claude-profile-soll'

/**
 * The permission mode a profile states, `default` included. Such a profile replaces Orca's own
 * permission for its start (#84), so the mode always reaches Claude as `--permission-mode`: left
 * out, `default` would fall to Claude's own `defaultMode` setting instead of what the profile says.
 */
export function statedPermissionMode(
  profile: Pick<ClaudeAgentProfile, 'permissionMode'>
): ClaudeProfilePermissionMode | undefined {
  return profile.permissionMode || undefined
}

export type ClaudeProfileLaunchFiles = {
  /** Where the caller writes `settings.content`; Claude reads it through `--settings`. */
  settingsPath: string
  /** Where the caller writes `mcpConfig.content`; Claude reads it through `--mcp-config`. */
  mcpConfigPath: string
}

export type ClaudeProfileLaunch = {
  argv: string[]
  settings: { content: string } | null
  mcpConfig: { content: string } | null
}

/**
 * Translate a profile into Claude CLI argv plus the two files that argv points at. Paths are
 * inputs, never inlined JSON, so quoting stays shell-neutral and remote hosts can write the files themselves.
 */
export function buildClaudeProfileLaunch(
  profile: ClaudeAgentProfile,
  options: { installedPlugins: readonly InstalledPluginRef[]; files: ClaudeProfileLaunchFiles }
): ClaudeProfileLaunch {
  const argv: string[] = []

  let settings: ClaudeProfileLaunch['settings'] = null
  if (profile.enabledPlugins) {
    const enabled = new Set(profile.enabledPlugins)
    const enabledPlugins: Record<string, boolean> = {}
    // Why: an org-synced plugin is switched like any other (#177, reverting #109): Claude honours
    // `"<name>@synced": false` from `--settings`, so a list that leaves one out keeps it unloaded.
    // Editor, picker and map follow the same rule (profileLoadsPlugin).
    for (const plugin of options.installedPlugins) {
      enabledPlugins[plugin.id] = enabled.has(plugin.id)
    }
    for (const id of enabled) {
      enabledPlugins[id] = true
    }
    settings = { content: JSON.stringify({ enabledPlugins }) }
    argv.push('--settings', options.files.settingsPath)
  }
  for (const dir of profile.pluginDirs ?? []) {
    argv.push('--plugin-dir', dir)
  }

  let mcpConfig: ClaudeProfileLaunch['mcpConfig'] = null
  if (profile.mcpServers) {
    mcpConfig = { content: JSON.stringify({ mcpServers: profile.mcpServers }) }
    argv.push('--mcp-config', options.files.mcpConfigPath, '--strict-mcp-config')
  }

  if (profile.model) {
    argv.push('--model', profile.model)
  }
  const permissionMode = statedPermissionMode(profile)
  if (permissionMode) {
    argv.push('--permission-mode', permissionMode)
  }
  if (profile.allowedTools?.length) {
    argv.push('--allowedTools', profile.allowedTools.join(','))
  }
  if (profile.disallowedTools?.length) {
    argv.push('--disallowedTools', profile.disallowedTools.join(','))
  }
  if (profile.appendSystemPrompt) {
    argv.push('--append-system-prompt', profile.appendSystemPrompt)
  }
  return { argv, settings, mcpConfig }
}
