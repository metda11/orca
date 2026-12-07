import { defineMethod } from '../../core'
import { ProfileStartParams } from '../../../../../shared/rpc-contract/claude-plugins/agent-profile-start-params'
import { ProfilePreflightParams } from '../../../../../shared/rpc-contract/claude-plugins/agent-profile-preflight-params'
import type { ProfileStartAnswer } from '../../../../../shared/agent-profile/universe/profile-start-answer'
import type { ProfilePreflightAnswer } from '../../../../../shared/agent-profile/universe/profile-preflight-answer'

// Starts a terminal that runs commands as this user, like `terminal.create`, hence `workspace`.
export const PROFILE_START_METHOD = defineMethod({
  name: 'claudePlugins.profileStart',
  permission: 'workspace',
  share: 'not-shared',
  params: ProfileStartParams,
  handler: async (params, { runtime }): Promise<ProfileStartAnswer> => {
    // Loaded on first use so the profile start code stays out of the eager boot graph.
    const { startProfileFromMap } =
      await import('../../../../claude/agent-profile/agent-profile-map-start')
    return startProfileFromMap(runtime, params)
  }
})

// Reads the workspace folder and the plugin inventory for one profile; writes and starts nothing.
export const PROFILE_PREFLIGHT_METHOD = defineMethod({
  name: 'claudePlugins.profilePreflight',
  permission: 'workspace',
  share: 'not-shared',
  params: ProfilePreflightParams,
  handler: async (params, { runtime }): Promise<ProfilePreflightAnswer> => {
    const { previewProfileFromMap } =
      await import('../../../../claude/agent-profile/agent-profile-map-preflight')
    return previewProfileFromMap(runtime, params)
  }
})
