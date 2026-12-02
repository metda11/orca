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

// Git takes `/` in a pathspec on every platform.
const LOCAL_SETTINGS = '.claude/settings.local.json'

export type McpApprovalDeps = {
  /** A settings file's text; null when it is missing or unreadable. */
  readText: (path: string) => Promise<string | null>
  /** The Claude config folder of the account the editor reads plugins for (`CLAUDE_CONFIG_DIR`). */
  configDir: () => string
  /** Claude's machine-wide `managed-settings.json`. */
  managedSettingsFile: () => string
  /**
   * Whether `<cwd>/.claude/settings.local.json` is the user's own file: git does not track it and
   * `.claude` is no link. Claude treats a tracked one as supplied by the repository.
   */
  localSettingsAreOwn: (cwd: string) => Promise<boolean>
}

const isNotARepository = (error: unknown): boolean => {
  const { message, stderr } = (error ?? {}) as {
    message?: unknown
    stderr?: unknown
  }
  return /not a git repository/i.test(`${String(message ?? '')}\n${String(stderr ?? '')}`)
}

/** Untracked, or no repository at all; any other git failure answers false. */
export async function localSettingsAreOwn(cwd: string): Promise<boolean> {
  const linked = await lstat(join(cwd, '.claude')).then(
    (entry) => entry.isSymbolicLink(),
    () => false
  )
  if (linked) {
    return false
  }
  try {
    const { stdout } = await gitExecFileAsync(
      ['ls-files', '--', LOCAL_SETTINGS],
      gitReadOptionsForWorktree(cwd)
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
