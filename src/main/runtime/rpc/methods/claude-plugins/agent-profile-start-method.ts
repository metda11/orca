import { defineMethod } from '../../core'
import { ProfileStartParams } from '../../../../../shared/rpc-contract/claude-plugins/agent-profile-start-params'
import type { ProfileStartAnswer } from '../../../../../shared/agent-profile/universe/profile-start-answer'

// Starts a terminal that runs commands as this user, like `terminal.create`, hence `workspace`.
export const PROFILE_START_METHOD = defineMethod({
  name: 'claudePlugins.profileStart',
  permission: 'workspace',
  params: ProfileStartParams,
  handler: async (params, { runtime }): Promise<ProfileStartAnswer> => {
    // Loaded on first use so the profile start code stays out of the eager boot graph.
    const { startProfileFromMap } =
      await import('../../../../claude/agent-profile/agent-profile-map-start')
    return startProfileFromMap(runtime, params)
  }
})
