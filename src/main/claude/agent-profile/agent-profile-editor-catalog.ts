import type { ClaudeAgentProfile } from '../../../shared/agent-profile/agent-profile-types'
import { DEFAULT_AGENT_PROFILES } from '../../../shared/agent-profile/default-agent-profiles'
import { agentProfileEditability } from '../../../shared/agent-profile/editor/agent-profile-editability'
import {
  redactAgentProfile,
  type AgentProfileEditorCatalog
} from '../../../shared/agent-profile/editor/agent-profile-editor-types'
import {
  agentProfileDigest,
  buildAgentProfileCatalog,
  seedDefaultAgentProfiles,
  type AgentProfileSettingsStore
} from './agent-profile-catalog-service'

/**
 * The catalog the editor panel gets. MCP configs (they can hold tokens in `env`) are reduced to
 * server names here, in the main process, so they never reach a plugin or its storage.
 */
export async function loadAgentProfileEditorCatalog(
  store: AgentProfileSettingsStore,
  options: { templates?: readonly ClaudeAgentProfile[] } = {}
): Promise<AgentProfileEditorCatalog> {
  const templates = options.templates ?? DEFAULT_AGENT_PROFILES
  seedDefaultAgentProfiles(store, templates)
  const settings = store.getSettings()
  const catalog = await buildAgentProfileCatalog(settings, templates)
  const taken = new Set([
    ...catalog.entries.map((entry) => entry.profile.id),
    // A local profile hidden behind a central one still owns its id.
    ...(settings.agentProfiles ?? []).map((profile) => profile.id)
  ])
  return {
    entries: catalog.entries.map((entry) => ({
      profile: redactAgentProfile(entry.profile),
      origin: entry.origin,
      editability: agentProfileEditability(entry),
      digest: agentProfileDigest(entry.profile),
      ...(entry.defaultState ? { defaultState: entry.defaultState } : {}),
      ...(entry.shadowsLocal ? { shadowsLocal: true } : {})
    })),
    takenIds: [...taken],
    warnings: catalog.warnings
  }
}
