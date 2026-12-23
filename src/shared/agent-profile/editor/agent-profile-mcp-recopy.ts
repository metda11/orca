import type { AgentProfileDraft } from './agent-profile-editor-types'
import type { McpServerSource } from './agent-profile-mcp-sources'

/** Keys whose change starts another program or reaches another server. */
const COMMAND_KEYS: readonly string[] = ['command', 'args', 'url']

/**
 * A workspace copy whose command, arguments or URL changed in the .mcp.json (#151). The approval in
 * Claude covers the server's name only, so a copy taken again runs that command wherever the profile
 * starts. A plugin copy is not singled out: its command moves with every synced `~gN` folder.
 */
export function recopyChangesCommand(
  source: McpServerSource | undefined,
  changedKeys: readonly string[] | undefined
): boolean {
  return (
    source?.kind === 'workspace' && (changedKeys ?? []).some((key) => COMMAND_KEYS.includes(key))
  )
}

/**
 * Asks main to copy one of the profile's own servers again on save, from `source` (the source main
 * found the copy no longer matches), or takes that back with null. Only while strict; the copy
 * happens only while the server stays switched on.
 */
export function setMcpServerRecopy(
  draft: AgentProfileDraft,
  name: string,
  source: McpServerSource | null
): AgentProfileDraft {
  if (draft.mcpServerNames === null || !draft.profileMcpServerNames.includes(name)) {
    return draft
  }
  const { [name]: _dropped, ...sources } = draft.mcpServerSources ?? {}
  const recopy = (draft.mcpServerRecopy ?? []).filter((entry) => entry !== name)
  const { mcpServerSources: _sources, mcpServerRecopy: _recopy, ...rest } = draft
  const nextSources = source ? { ...sources, [name]: source } : sources
  const nextRecopy = source ? [...recopy, name] : recopy
  return {
    ...rest,
    ...(Object.keys(nextSources).length > 0 ? { mcpServerSources: nextSources } : {}),
    ...(nextRecopy.length > 0 ? { mcpServerRecopy: nextRecopy } : {})
  }
}
