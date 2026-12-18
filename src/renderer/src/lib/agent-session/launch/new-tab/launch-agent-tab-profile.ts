import { toast } from 'sonner'
import { isWebRuntimeSessionActive } from '@/runtime/web-session-tabs-sync/identity/web-runtime-session-environment'
import { runtimeEnvironmentIdOrLocalUnlessTwin } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { worktreeUsesWslPath } from '@/store/terminals/tabs/creation/terminal-workspace-routing'
import type { AppState } from '@/store/types'
import type { AgentProfileLaunchRequest } from '../../../../../../shared/agent-profile/claude-profile-startup-args'
import type { ClaudeAgentProfile } from '../../../../../../shared/agent-profile/agent-profile-types'
import { withAgentProfileSpawnEnv } from '../../../../../../shared/agent-profile/agent-profile-spawn-carrier'
import { readEffectiveAgentProfiles } from '@/lib/agent-session/launch/profile/effective-agent-profiles'
import { resolveAgentProfileLaunchRequest } from '@/lib/agent-session/launch/profile/agent-profile-launch-request'
import { agentProfileTabRunsElsewhere } from '@/lib/agent-session/launch/profile/agent-profile-tab-runtime'
import {
  agentProfileChatRefusalText,
  agentProfilePromptWaitRefusalText
} from '@/lib/agent-session/launch/profile/agent-profile-refusal-text'
import type { LaunchAgentInNewTabArgs } from './launch-agent-in-new-tab-args'
import type { AgentTabLaunchOutcome } from './launch-agent-in-new-tab-host-agents'
import { refuseAgentTabLaunch } from './launch-agent-tab-refusal'

export type NewTabAgentProfileStart = {
  request: AgentProfileLaunchRequest | undefined
  /** The list the request was resolved against (central profiles included), for the startup plan. */
  profiles?: ClaudeAgentProfile[]
  /**
   * The tab startup's env with the profile id main's `pty:spawn` takes out (see
   * `agent-profile-spawn-carrier.ts`); spread after the plan's own `env`, never into `launchConfig`.
   */
  spawnEnv: (env: Record<string, string> | undefined) => { env?: Record<string, string> }
}

export type NewTabAgentProfilePlan = NewTabAgentProfileStart | { refused: AgentTabLaunchOutcome }

/** Starts that cannot carry a profile refuse it rather than start without it. */
export function refuseAgentProfileStart(
  args: LaunchAgentInNewTabArgs,
  message: string,
  notifyFailure: boolean
): AgentTabLaunchOutcome {
  return refuseAgentTabLaunch(args, message, () => toast.error(message), notifyFailure)
}

export function refuseAgentProfileInChat(
  args: LaunchAgentInNewTabArgs,
  notifyFailure: boolean
): AgentTabLaunchOutcome {
  return refuseAgentProfileStart(args, agentProfileChatRefusalText(), notifyFailure)
}

/**
 * Profile files live on this machine, so a remote, WSL or web-hosted workspace cannot carry a
 * profile; nor can a Windows path whose new tab would run in WSL (#130).
 */
export function agentProfileHostIsLocal(
  store: AppState,
  worktreeId: string,
  isRemote: boolean
): boolean {
  return (
    !isRemote &&
    !worktreeUsesWslPath(store, worktreeId) &&
    !isWebRuntimeSessionActive(runtimeEnvironmentIdOrLocalUnlessTwin(store, worktreeId)) &&
    !agentProfileTabRunsElsewhere(store, worktreeId)
  )
}

function profileStart(
  request: AgentProfileLaunchRequest | undefined,
  profiles?: ClaudeAgentProfile[]
): NewTabAgentProfileStart {
  return {
    request,
    ...(profiles ? { profiles } : {}),
    spawnEnv: (env) => withAgentProfileSpawnEnv(env, request)
  }
}

/** Resolve the request a terminal tab start applies, or the refusal that replaces a start without it. */
export function planNewTabAgentProfile(
  args: LaunchAgentInNewTabArgs,
  context: { store: AppState; isRemote: boolean; notifyFailure: boolean }
): NewTabAgentProfilePlan {
  const { store, isRemote, notifyFailure } = context
  if (!args.agentProfileId) {
    return profileStart(undefined)
  }
  // Why: a prompt that waits for the agent starts through the host route, which does not carry a profile.
  if (args.prompt?.trim() && args.promptDelivery === 'submit-after-ready') {
    return {
      refused: refuseAgentProfileStart(args, agentProfilePromptWaitRefusalText(), notifyFailure)
    }
  }
  const profiles = readEffectiveAgentProfiles(store.settings?.agentProfiles)
  const resolved = resolveAgentProfileLaunchRequest({
    agent: args.agent,
    profileId: args.agentProfileId,
    profiles,
    hostIsLocal: agentProfileHostIsLocal(store, args.worktreeId, isRemote)
  })
  return resolved.ok
    ? profileStart(resolved.request, profiles)
    : { refused: refuseAgentProfileStart(args, resolved.message, notifyFailure) }
}
