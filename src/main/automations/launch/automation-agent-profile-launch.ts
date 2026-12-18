import { randomUUID } from 'node:crypto'
import type { Automation } from '../../../shared/automations/automation-definition'
import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import type { Repo } from '../../../shared/repository/repo-types'
import { agentProfileRefusalMessage } from '../../../shared/agent-profile/agent-profile-refusal-copy'
import {
  AgentProfileLaunchError,
  type AgentProfileLaunchRequest
} from '../../../shared/agent-profile/claude-profile-startup-args'
import { makePaneKey } from '../../../shared/workspace-layout/stable-pane-id'
import type { AgentLaunchRuntime } from '../../../shared/agent-launch/startup/agent-launch-runtime'
import { resolveAgentProfileLaunchRequest } from '../../claude/agent-profile/agent-profile-launch-request'
import {
  resolveAgentProfileLaunchRuntime,
  resolveNewWorktreeAgentProfileLaunchRuntime
} from '../../claude/agent-profile/agent-profile-launch-runtime'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import type { TerminalWorkspaceLaunchScope } from '../../runtime/orchestration/terminal-authority/structured-sessions/runtime-legacy-worker-terminal-recovery-types'
import { AutomationRunLaunchError } from './automation-launch'

/** Run failure for a start that cannot carry the profile; a run without it would do less than configured. */
export function automationAgentProfileRefusal(message: string): AutomationRunLaunchError {
  return new AutomationRunLaunchError(`Agent profile not applied: ${message}`)
}

/**
 * The pane a run with a profile starts in, minted before the spawn so the run record can name it;
 * undefined without a profile. Why: the header chip and the session binding find a run only by its
 * pane, and the pane would otherwise exist only after the record is written.
 */
export function automationProfilePaneKey(
  automation: Pick<Automation, 'agentProfileId'>
): string | undefined {
  return automation.agentProfileId ? makePaneKey(randomUUID(), randomUUID()) : undefined
}

/**
 * The runtime a run's terminal will start Claude in: the existing workspace's, else the new
 * worktree's, resolved only when the run has a profile to check it against (#129).
 */
export function automationProfileLaunchRuntime(
  runtime: Pick<OrcaRuntimeService, 'requireStore'>,
  existingScope: TerminalWorkspaceLaunchScope | undefined,
  repo: Repo
): () => AgentLaunchRuntime | Error {
  return () =>
    existingScope
      ? resolveAgentProfileLaunchRuntime(runtime.requireStore(), existingScope)
      : resolveNewWorktreeAgentProfileLaunchRuntime(runtime.requireStore(), repo)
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
  /** From `automationProfilePaneKey`; the terminal must start in exactly this pane. */
  paneKey?: string
  /** From `automationProfileLaunchRuntime`; a WSL runtime refuses the run before anything is written. */
  launchRuntime: () => AgentLaunchRuntime | Error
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
      launchRuntime: args.launchRuntime,
      ...(args.paneKey ? { paneKey: args.paneKey } : {}),
      ...(args.userDataDir ? { userDataDir: args.userDataDir } : {})
    })
  } catch (error) {
    if (error instanceof AgentProfileLaunchError) {
      throw automationAgentProfileRefusal(agentProfileRefusalMessage(error))
    }
    throw error
  }
}
