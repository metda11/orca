import type { Automation } from '../../../shared/automations/automation-definition'
import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import type { Repo } from '../../../shared/repository/repo-types'
import { agentProfileRefusalMessage } from '../../../shared/agent-profile/agent-profile-refusal-copy'
import {
  AgentProfileLaunchError,
  type AgentProfileLaunchRequest
} from '../../../shared/agent-profile/claude-profile-startup-args'
import { resolveAgentProfileLaunchRequest } from '../../claude/agent-profile/agent-profile-launch-request'
import { AutomationRunLaunchError } from './automation-launch'

/** Run failure for a start that cannot carry the profile; a run without it would do less than configured. */
export function automationAgentProfileRefusal(message: string): AutomationRunLaunchError {
  return new AutomationRunLaunchError(`Agent profile not applied: ${message}`)
}

/**
 * Writes the profile files for this run and names them for the startup plan; undefined when the
 * automation has no profile. Anything the profile cannot start on refuses the run.
 */
export async function prepareAutomationAgentProfile(args: {
  automation: Pick<Automation, 'agentProfileId' | 'agentId'>
  repo: Pick<Repo, 'connectionId' | 'executionHostId' | 'path'>
  cwd: string
  /** Local profiles plus the central folder; a central profile is not in `agentProfiles`. */
  settings:
    | Pick<
        GlobalSettings,
        'agentProfiles' | 'agentProfileCentralDir' | 'agentProfileDefaultBaselines'
      >
    | undefined
  userDataDir?: string
}): Promise<AgentProfileLaunchRequest | undefined> {
  const { automation, repo, cwd } = args
  const id = automation.agentProfileId
  if (!id) {
    return undefined
  }
  try {
    return await resolveAgentProfileLaunchRequest({
      profileId: id,
      agentId: automation.agentId,
      repo,
      cwd,
      settings: args.settings,
      ...(args.userDataDir ? { userDataDir: args.userDataDir } : {})
    })
  } catch (error) {
    if (error instanceof AgentProfileLaunchError) {
      throw automationAgentProfileRefusal(agentProfileRefusalMessage(error))
    }
    throw error
  }
}
