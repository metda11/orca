import { defineMethod } from '../../core'
import {
  ProfileEditorCatalogParams,
  ProfileEditorSaveParams
} from '../../../../../shared/rpc-contract/claude-plugins/agent-profile-editor-params'
import {
  redactAgentProfile,
  type AgentProfileSaveResult
} from '../../../../../shared/agent-profile/editor/agent-profile-editor-types'
import { loadAgentProfileEditorCatalog } from '../../../../claude/agent-profile/agent-profile-editor-catalog'
import { saveLocalAgentProfile } from '../../../../claude/agent-profile/agent-profile-local-save'
import { agentProfileSettingsStoreOf } from '../../../../claude/agent-profile/agent-profile-runtime-store'

// The `claudePlugins.` prefix is already a registered lazy group, which keeps these off upstream registries.
export const AGENT_PROFILE_EDITOR_METHODS = [
  defineMethod({
    name: 'claudePlugins.profileEditorCatalog',
    permission: 'workspace',
    params: ProfileEditorCatalogParams,
    handler: async (_params, { runtime }) => {
      const store = agentProfileSettingsStoreOf(runtime.requireStore())
      if (!store) {
        throw new Error('The agent profile store is not available on this host.')
      }
      return loadAgentProfileEditorCatalog(store)
    }
  }),
  defineMethod({
    name: 'claudePlugins.profileEditorSave',
    permission: 'settings-write',
    params: ProfileEditorSaveParams,
    handler: async (params, { runtime }): Promise<AgentProfileSaveResult> => {
      const store = agentProfileSettingsStoreOf(runtime.requireStore())
      if (!store) {
        return { ok: false, reason: 'unavailable' }
      }
      const result = await saveLocalAgentProfile(store, params)
      return result.ok
        ? { ok: true, profile: redactAgentProfile(result.profile), digest: result.digest }
        : result
    }
  })
]
