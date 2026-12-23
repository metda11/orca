import { defineMethod } from '../../core'
import { PROFILE_PREFLIGHT_METHOD, PROFILE_START_METHOD } from './agent-profile-start-method'
import {
  ProfileEditorCatalogParams,
  ProfileEditorMcpCopiesParams,
  ProfileEditorResetDefaultParams,
  ProfileEditorSaveParams
} from '../../../../../shared/rpc-contract/claude-plugins/agent-profile-editor-params'
import {
  redactAgentProfile,
  type AgentProfileMcpCopies,
  type AgentProfileSaveResult
} from '../../../../../shared/agent-profile/editor/agent-profile-editor-types'
import { loadAgentProfileEditorCatalog } from '../../../../claude/agent-profile/agent-profile-editor-catalog'
import { saveLocalAgentProfile } from '../../../../claude/agent-profile/agent-profile-local-save'
import {
  buildAgentProfileCatalog,
  resetDefaultAgentProfile
} from '../../../../claude/agent-profile/agent-profile-catalog-service'
import { findStaleMcpCopies } from '../../../../claude/agent-profile/agent-profile-mcp-copy-state'
import type { AgentProfileResetDefaultResult } from '../../../../../shared/agent-profile/editor/agent-profile-editor-types'
import { agentProfileSettingsStoreOf } from '../../../../claude/agent-profile/agent-profile-runtime-store'

export const PROFILE_EDITOR_CATALOG_METHOD = defineMethod({
  name: 'claudePlugins.profileEditorCatalog',
  permission: 'workspace',
  share: 'not-shared',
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
  share: 'not-shared',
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

/**
 * The catalog's servers whose copied config no longer matches their source in `cwd` (#120), by
 * profile id: names, sources and the names of the keys that differ (#151); main compares the
 * configs. Writes nothing.
 */
export const PROFILE_EDITOR_MCP_COPIES_METHOD = defineMethod({
  name: 'claudePlugins.profileEditorMcpCopies',
  permission: 'workspace',
  share: 'not-shared',
  params: ProfileEditorMcpCopiesParams,
  handler: async (params, { runtime }): Promise<AgentProfileMcpCopies> => {
    const store = agentProfileSettingsStoreOf(runtime.requireStore())
    if (!store) {
      throw new Error('The agent profile store is not available on this host.')
    }
    const catalog = await buildAgentProfileCatalog(store.getSettings())
    const profiles = catalog.entries.map((entry) => entry.profile)
    return findStaleMcpCopies(profiles, params.cwd ?? null)
  }
})

/** Puts a default copy back to its template; an edited copy is first kept as `<id>-edited`. */
export const PROFILE_EDITOR_RESET_DEFAULT_METHOD = defineMethod({
  name: 'claudePlugins.profileEditorResetDefault',
  permission: 'settings-write',
  share: 'not-shared',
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
  share: 'not-shared',
  params: ProfileEditorCatalogParams,
  // Why dynamic: the slot shares the plugin-startup chunk with its IPC handler; a static import here
  // ties lazy-misc to that chunk, which the main-chunk isolation guard refuses at build time.
  handler: async (): Promise<{ profileId: string | null }> => {
    const { profileEditorTarget } =
      await import('../../../../claude/agent-profile/profile-editor-target')
    return profileEditorTarget.take()
  }
})

// The `claudePlugins.` prefix is already a registered lazy group, which keeps these off upstream registries.
export const AGENT_PROFILE_EDITOR_METHODS = [
  PROFILE_EDITOR_CATALOG_METHOD,
  PROFILE_EDITOR_SAVE_METHOD,
  PROFILE_EDITOR_MCP_COPIES_METHOD,
  PROFILE_EDITOR_RESET_DEFAULT_METHOD,
  PROFILE_EDITOR_TAKE_TARGET_METHOD,
  PROFILE_START_METHOD,
  PROFILE_PREFLIGHT_METHOD
]
