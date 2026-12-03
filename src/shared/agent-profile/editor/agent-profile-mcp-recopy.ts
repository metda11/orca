import type { AgentProfileDraft } from './agent-profile-editor-types'
import type { McpServerSource } from './agent-profile-mcp-sources'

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
