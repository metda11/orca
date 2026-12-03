// Main's own check before a workspace `.mcp.json` server is copied into a profile: did the user
// approve it in Claude for that folder? The editor offers only approved servers; the save does not
// rely on the panel. Where the approvals live: code.claude.com/docs/en/settings-reference and
// /docs/en/mcp#project-server-approvals-and-workspace-trust (read 2026-12-02).
import { lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { gitExecFileAsync } from '../../git/command-runner/git-exec-file'
import { gitReadOptionsForWorktree } from '../../git/command-runner/git-runtime-options'
import { readPluginMetadataFile } from '../../skills/discovery/plugin-skill-metadata'
import { claudeManagedSettingsFile } from '../configuration/claude-managed-settings-file'
import { approvedMcpjsonServers } from '../plugin-inventory/claude-mcpjson-approval'
import { accountConfigDir } from '../plugin-inventory/claude-plugin-inventory'

const LOCAL_SETTINGS = join('.claude', 'settings.local.json')
// Relative to `.claude`, in any case: Windows and macOS read `.Claude/Settings.Local.json` as this file.
const LOCAL_SETTINGS_PATHSPEC = ':(icase)settings.local.json'

export type McpApprovalDeps = {
  /** A settings file's text; null when it is missing or unreadable. */
  readText: (path: string) => Promise<string | null>
  /** The Claude config folder of the account the editor reads plugins for (`CLAUDE_CONFIG_DIR`). */
  configDir: () => string
  /** Claude's machine-wide `managed-settings.json`. */
  managedSettingsFile: () => string
  /**
   * Whether `<cwd>/.claude/settings.local.json` is the user's own file: git does not track it (in
   * any case of its name, nor in a `.claude` submodule) and `.claude` is a real folder. Claude
   * treats a tracked one as supplied by the repository.
   */
  localSettingsAreOwn: (cwd: string) => Promise<boolean>
}

// The English text is safe to match: gitExecFileAsync pins git's output to English (nonInteractiveGitEnv).
const isNotARepository = (error: unknown): boolean => {
  const { message, stderr } = (error ?? {}) as {
    message?: unknown
    stderr?: unknown
  }
  return /not a git repository/i.test(`${String(message ?? '')}\n${String(stderr ?? '')}`)
}

/**
 * Untracked, or no repository at all; a missing or linked `.claude` and any other git failure answer
 * false. Git runs inside `.claude`, so a `.claude` submodule answers for its own files, which the
 * parent's index does not list. On a case-sensitive disk a tracked `Settings.Local.json` makes the
 * user's file count as the repository's too: stricter, never looser.
 */
export async function localSettingsAreOwn(cwd: string): Promise<boolean> {
  const folder = join(cwd, '.claude')
  const entry = await lstat(folder).catch(() => null)
  if (!entry?.isDirectory()) {
    return false
  }
  try {
    const { stdout } = await gitExecFileAsync(
      ['ls-files', '--', LOCAL_SETTINGS_PATHSPEC],
      gitReadOptionsForWorktree(folder)
    )
    return stdout.trim() === ''
  } catch (error) {
    return isNotARepository(error)
  }
}

const defaultDeps: McpApprovalDeps = {
  readText: readPluginMetadataFile,
  configDir: () => accountConfigDir(null).configDir,
  managedSettingsFile: () => claudeManagedSettingsFile(),
  localSettingsAreOwn
}

/**
 * True when `name` of the `.mcp.json` in `cwd` is approved: listed in `enabledMcpjsonServers` or
 * covered by `enableAllProjectMcpServers` in the user's settings, managed settings (the file and
 * the cached server-managed copy) or the folder's own local settings, and rejected by
 * `disabledMcpjsonServers` nowhere (the repository's shared `.claude/settings.json` included).
 * Stricter than Claude where they differ: the repository's own files never approve.
 */
export async function isWorkspaceMcpServerApproved(
  cwd: string,
  name: string,
  deps: McpApprovalDeps = defaultDeps
): Promise<boolean> {
  const configDir = deps.configDir()
  const [user, managed, serverManaged, project, local, localIsOwn] = await Promise.all([
    deps.readText(join(configDir, 'settings.json')),
    deps.readText(deps.managedSettingsFile()),
    deps.readText(join(configDir, 'remote-settings.json')),
    deps.readText(join(cwd, '.claude', 'settings.json')),
    deps.readText(join(cwd, LOCAL_SETTINGS)),
    deps.localSettingsAreOwn(cwd).catch(() => false)
  ])
  return (
    approvedMcpjsonServers(
      [name],
      [
        { text: user, canApprove: true },
        { text: managed, canApprove: true },
        { text: serverManaged, canApprove: true },
        { text: project, canApprove: false },
        { text: local, canApprove: localIsOwn }
      ]
    ).length === 1
  )
}
