// Which servers of a project `.mcp.json` the user approved in Claude for one folder, read from
// settings texts alone. Keys and rules: code.claude.com/docs/en/settings-reference
// (`enabledMcpjsonServers`, `enableAllProjectMcpServers`, `disabledMcpjsonServers`; read 2026-12-02).
// Claude's approval dialog writes them to the folder's `.claude/settings.local.json`.
import { parseJsonObject } from '../../../shared/workspace-setup/setup-script-import-parsers'

/** One settings file's text, and whether an approval in it counts. */
export type McpjsonSettingsFile = {
  text: string | null
  /**
   * False for a file the repository can supply (its shared `.claude/settings.json`, or a local file
   * git tracks): its rejections count, its approvals do not, so a repository cannot approve itself.
   */
  canApprove: boolean
}

const namesIn = (value: unknown): Set<string> =>
  new Set(
    Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
  )

/**
 * The names out of `names` the user approved. A rejection in any file wins, as in Claude. An
 * approval counts only from a file that `canApprove`. `enableAllProjectMcpServers: false` in any
 * file switches approve-all off: Claude lets the higher-ranked file decide, this never comes out
 * looser than that.
 */
export function approvedMcpjsonServers(
  names: readonly string[],
  files: readonly McpjsonSettingsFile[]
): string[] {
  const settings = files.map((file) => ({
    canApprove: file.canApprove,
    values: parseJsonObject(file.text) ?? {}
  }))
  const rejected = new Set(
    settings.flatMap(({ values }) => [...namesIn(values.disabledMcpjsonServers)])
  )
  const approving = settings.filter((file) => file.canApprove).map((file) => file.values)
  const all =
    approving.some((values) => values.enableAllProjectMcpServers === true) &&
    !settings.some(({ values }) => values.enableAllProjectMcpServers === false)
  const enabled = new Set(approving.flatMap((values) => [...namesIn(values.enabledMcpjsonServers)]))
  return names.filter((name) => !rejected.has(name) && (all || enabled.has(name)))
}
