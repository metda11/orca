import { defineMethod } from '../../core'
import { PROFILE_PREFLIGHT_METHOD, PROFILE_START_METHOD } from './agent-profile-start-method'
import {
  ProfileEditorCatalogParams,
  ProfileEditorResetDefaultParams,
  ProfileEditorSaveParams
} from '../../../../../shared/rpc-contract/claude-plugins/agent-profile-editor-params'
import {
  redactAgentProfile,
  type AgentProfileSaveResult
} from '../../../../../shared/agent-profile/editor/agent-profile-editor-types'
import { loadAgentProfileEditorCatalog } from '../../../../claude/agent-profile/agent-profile-editor-catalog'
import { saveLocalAgentProfile } from '../../../../claude/agent-profile/agent-profile-local-save'
import { resetDefaultAgentProfile } from '../../../../claude/agent-profile/agent-profile-catalog-service'
import type { AgentProfileResetDefaultResult } from '../../../../../shared/agent-profile/editor/agent-profile-editor-types'
import { agentProfileSettingsStoreOf } from '../../../../claude/agent-profile/agent-profile-runtime-store'
import { profileEditorTarget } from '../../../../claude/agent-profile/profile-editor-target'

export const PROFILE_EDITOR_CATALOG_METHOD = defineMethod({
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
})

export const PROFILE_EDITOR_SAVE_METHOD = defineMethod({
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

/** Puts a default copy back to its template; an edited copy is first kept as `<id>-edited`. */
export const PROFILE_EDITOR_RESET_DEFAULT_METHOD = defineMethod({
  name: 'claudePlugins.profileEditorResetDefault',
  permission: 'settings-write',
  params: ProfileEditorResetDefaultParams,
  handler: async (params, { runtime }): Promise<AgentProfileResetDefaultResult> => {
    const store = agentProfileSettingsStoreOf(runtime.requireStore())
    if (!store) {
      return { ok: false, reason: 'unavailable' }
    }
    return resetDefaultAgentProfile(store, params.id)
  }
})

/** The profile the start picker asked the editor to show, handed out once (null when none waits). */
export const PROFILE_EDITOR_TAKE_TARGET_METHOD = defineMethod({
  name: 'claudePlugins.profileEditorTakeTarget',
  permission: 'workspace',
  params: ProfileEditorCatalogParams,
  handler: async (): Promise<{ profileId: string | null }> => profileEditorTarget.take()
})

// The `claudePlugins.` prefix is already a registered lazy group, which keeps these off upstream registries.
export const AGENT_PROFILE_EDITOR_METHODS = [
  PROFILE_EDITOR_CATALOG_METHOD,
  PROFILE_EDITOR_SAVE_METHOD,
  PROFILE_EDITOR_RESET_DEFAULT_METHOD,
  PROFILE_EDITOR_TAKE_TARGET_METHOD,
  PROFILE_START_METHOD,
  PROFILE_PREFLIGHT_METHOD
]
